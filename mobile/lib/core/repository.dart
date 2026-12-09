import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import '../ui/radio_ui.dart';
import 'episode.dart';

typedef ProgramLoader = Future<String> Function(String);

class RadioFailure implements Exception {
  RadioFailure(this.message);
  final String message;
}

class EpisodeRepository {
  EpisodeRepository({ProgramLoader? loader, HttpClient? client})
    : _load = loader ?? rootBundle.loadString,
      _http = client ?? HttpClient() {
    _http.connectionTimeout = const Duration(seconds: 10);
  }
  final ProgramLoader _load;
  final _excludedTitles = <String>{};
  final _excludedArtists = <String>{};
  List<Map<String, String>> _history = [];
  void clearConversation() => _history = [];
  void clearPreferences() {
    _excludedTitles.clear();
    _excludedArtists.clear();
  }

  final HttpClient _http;
  Uri? _base;
  String _token = '';
  String get service => _base?.toString() ?? '';
  void configure(String value, String token) {
    if (value.trim().isEmpty) {
      _base = null;
      _token = '';
      return;
    }
    final u = Uri.tryParse(value.trim());
    if (u == null ||
        u.scheme != 'https' ||
        u.host.isEmpty ||
        u.userInfo.isNotEmpty ||
        u.hasQuery ||
        u.hasFragment ||
        value.length > 500 ||
        token.length > 2048 ||
        RegExp(r'[\x00-\x20\x7f]').hasMatch(token.trim())) {
      throw RadioFailure('请填写可信 HTTPS 服务根地址，不要在地址里放密钥。');
    }
    _base = u.replace(path: u.path.replaceAll(RegExp(r'/+$'), ''));
    _token = token.trim();
  }

  Future<String> _post(String path, Map<String, dynamic> body) async {
    final base = _base;
    final requestToken = _token;
    if (base == null) throw RadioFailure('未连接节目服务');
    final target = base.replace(path: '${base.path}$path');
    HttpClientRequest? request;
    try {
      return await (() async {
        request = await _http.postUrl(target);
        final req = request!;
        req.followRedirects = false;
        req.headers.contentType = ContentType.json;
        if (requestToken.isNotEmpty) {
          req.headers.set(
            HttpHeaders.authorizationHeader,
            'Bearer $requestToken',
          );
        }
        req.add(utf8.encode(jsonEncode(body)));
        final res = await req.close();
        final bytes = <int>[];
        await for (final chunk in res) {
          if (bytes.length + chunk.length > 700000) {
            throw RadioFailure('节目响应过大');
          }
          bytes.addAll(chunk);
        }
        if (res.statusCode != 200) {
          throw RadioFailure(switch (res.statusCode) {
            401 || 403 => '电台服务拒绝访问，请检查地址和本次连接口令。',
            429 => '电台服务正忙，请稍后再试。',
            _ => '电台服务暂时不可用（${res.statusCode}）。',
          });
        }
        return utf8.decode(bytes);
      })().timeout(const Duration(seconds: 65));
    } on TimeoutException {
      request?.abort();
      throw RadioFailure('节目服务响应超时，请稍后重试。');
    } on IOException {
      throw RadioFailure('无法连接电台服务，请检查网络。');
    }
  }

  Future<Episode> local(RadioOrigin origin) async => Episode.decode(
    await _load(
      "assets/program/${switch (origin) {
        RadioOrigin.daily => 'daily',
        RadioOrigin.commute => 'commute',
        RadioOrigin.night => 'quiet',
        RadioOrigin.chat => 'chat',
      }}.json",
    ),
  );
  Future<Episode> start(RadioOrigin origin, {String prompt = ''}) async {
    if (_base == null) {
      return local(
        origin == RadioOrigin.chat && prompt.isNotEmpty
            ? _mood(prompt)
            : origin,
      );
    }
    return Episode.decode(
      await _post('/v1/episodes', {
        'mode': switch (origin) {
          RadioOrigin.daily => 'daily',
          RadioOrigin.chat => 'chat',
          _ => 'scene',
        },
        if (origin == RadioOrigin.commute || origin == RadioOrigin.night)
          'scene': origin == RadioOrigin.commute ? '下班路上' : '深夜独处',
        if (origin == RadioOrigin.chat || prompt.isNotEmpty)
          'prompt': prompt.isNotEmpty ? prompt : '为我做一档轻松的陪伴电台。',
      }),
    );
  }

  RadioOrigin _mood(String value) => RegExp('静|慢|睡|累|休息|深夜|放松').hasMatch(value)
      ? RadioOrigin.night
      : RegExp('路|走|通勤|快|动|活力').hasMatch(value)
      ? RadioOrigin.commute
      : RadioOrigin.chat;

  Future<Episode> adjust(Episode e, int index, String prompt) async {
    if (_base != null) {
      return Episode.decode(
        await _post('/v1/adjust', {
          'episode': {'id': e.id},
          'currentSegmentId': e.segments[index].id,
          'prompt': prompt,
        }),
      );
    }
    if (index >= e.segments.length - 1) return e;
    final fixture = await local(_mood(prompt));
    final catalog = await Future.wait(RadioOrigin.values.map(local));
    final existing = e.segments.take(index + 1).toList();
    final heard = existing
        .where((s) => s.kind == 'song')
        .map((s) => s.title)
        .toSet();
    if (RegExp('不要|别放|不想|排除|别播|不听|跳过').hasMatch(prompt)) {
      for (final song
          in catalog.expand((x) => x.segments).where((x) => x.kind == 'song')) {
        if (prompt.contains(song.title)) _excludedTitles.add(song.title);
        if (song.artist.isNotEmpty && prompt.contains(song.artist)) {
          _excludedArtists.add(song.artist);
        }
      }
    }
    final songsLeft = e.segments
        .skip(index + 1)
        .where((s) => s.kind == 'song')
        .length;
    final stamp = DateTime.now().microsecondsSinceEpoch;
    int inserted = 0, sequence = 0;
    void append(Segment part) {
      existing.add(
        Segment(
          'local-$stamp-${sequence++}',
          part.kind,
          part.title,
          part.artist,
          part.text,
          part.audio,
          part.duration,
        ),
      );
    }

    for (final candidate in [fixture, ...catalog]) {
      for (
        int j = 1;
        j < candidate.segments.length && inserted < songsLeft;
        j++
      ) {
        final song = candidate.segments[j];
        if (song.kind != 'song' ||
            _excludedTitles.contains(song.title) ||
            _excludedArtists.contains(song.artist) ||
            !heard.add(song.title)) {
          continue;
        }
        final intro = candidate.segments[j - 1];
        // Generic episode openings refer to an entire new show. Do not replay them mid-show.
        if (j > 1 && intro.kind == 'host' && existing.last.kind != 'host') {
          append(intro);
        }
        append(song);
        inserted++;
      }
    }
    final outro = e.segments.last;
    if (outro.kind == 'host' && existing.last.id != outro.id) append(outro);
    return e.withSegments(existing, newNotice: '离线示例已调整后续安排，当前片段不变。');
  }

  Future<String> chat(String message, String topic) async {
    if (_base != null) {
      final turnHistory = _history;
      final data = jsonDecode(
        await _post('/v1/chat', {
          'message': message,
          'topic': topic,
          'history': turnHistory,
        }),
      );
      if (data is! Map<String, dynamic>) throw const FormatException('回复格式错误');
      final reply = requireString(data, 'reply', 4000);
      if (identical(turnHistory, _history)) {
        _history = [
          ...turnHistory,
          {'role': 'user', 'content': message},
          {
            'role': 'assistant',
            'content': reply.length > 450 ? reply.substring(0, 450) : reply,
          },
        ];
        if (_history.length > 6) {
          _history = _history.sublist(_history.length - 6);
        }
      }
      return data['isDemo'] == true ? '示例主持：$reply' : reply;
    }
    if (RegExp('什么歌|哪首|在播|哪一首').hasMatch(message) && topic.isNotEmpty) {
      return '现在这一段叫《$topic》。';
    }
    if (RegExp('好累|累了|难过|不开心|压力').hasMatch(message)) {
      return '听起来今天并不轻松。这里不急着说话，我们可以先听一段舒缓的音乐。';
    }
    if (RegExp('天气|新闻|气温').hasMatch(message)) {
      return '这里是离线示例，没有实时天气或新闻。连接你信任的节目服务后再来聊。';
    }
    return '听到了。这里是离线示例主持人；退出实时对话后，可以留言调整下一段节目。';
  }

  void close() => _http.close(force: true);
}
