import 'dart:convert';

class Segment {
  const Segment(
    this.id,
    this.kind,
    this.title,
    this.artist,
    this.text,
    this.audio,
    this.duration,
  );
  final String id, kind, title, artist, text, audio;
  final Duration duration;

  Uri get uri => audio.startsWith('asset:')
      ? Uri(scheme: 'asset', path: '/${audio.substring(6)}')
      : Uri.parse(audio);

  static Segment decode(Map<String, dynamic> raw) {
    final id = requireString(raw, 'id', 180);
    final kind = requireString(raw, 'kind', 12);
    final title = requireString(raw, 'title', 300);
    final audio = requireString(raw, 'audio', 6000);
    final duration = raw['durationMs'];
    final uri = Uri.tryParse(audio);
    if (!['host', 'song'].contains(kind) ||
        duration is! int ||
        duration < 0 ||
        duration > 86400000 ||
        !(RegExp(
              r'^asset:assets/audio/[A-Za-z0-9_-]+\.(mp3|wav|m4a)$',
            ).hasMatch(audio) ||
            (uri != null &&
                uri.scheme == 'https' &&
                uri.host.isNotEmpty &&
                uri.userInfo.isEmpty))) {
      throw const FormatException('节目格式不正确');
    }
    return Segment(
      id,
      kind,
      title,
      optionalString(raw['artist'], 300),
      optionalString(raw['text'], 5000),
      audio,
      Duration(milliseconds: duration),
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'kind': kind,
    'title': title,
    'artist': artist,
    'text': text,
    'audio': audio,
    'durationMs': duration.inMilliseconds,
  };
}

String requireString(Map<String, dynamic> object, String name, int max) {
  final s = optionalString(object[name], max);
  if (s.trim().isEmpty) throw FormatException('节目缺少 $name');
  return s;
}

String optionalString(Object? v, int max) {
  if (v == null) return '';
  if (v is! String || v.length > max) throw const FormatException('节目格式不正确');
  return v;
}

class Episode {
  Episode(
    this.id,
    this.mode,
    this.title,
    this.isDemo,
    this.notice,
    this.sources,
    this.segments,
  );
  final String id, mode, title, notice;
  final bool isDemo;
  final List<({String title, String url})> sources;
  final List<Segment> segments;

  static Episode decode(String value) {
    final data = jsonDecode(value);
    if (data is! Map<String, dynamic>) throw const FormatException('无效的节目');
    final raw = data['segments'];
    if (raw is! List || raw.isEmpty || raw.length > 120) {
      throw const FormatException('节目单为空或过长');
    }
    final segments = raw
        .map((e) => Segment.decode(e as Map<String, dynamic>))
        .toList(growable: false);
    if (segments.map((s) => s.id).toSet().length != segments.length) {
      throw const FormatException('节目段落重复');
    }
    final sourceData = data['sources'] ?? [];
    if (sourceData is! List || sourceData.length > 50) {
      throw const FormatException('新闻来源不正确');
    }
    final sources = sourceData
        .whereType<Map<String, dynamic>>()
        .map(
          (s) => (
            title: optionalString(s['title'], 300),
            url: optionalString(s['url'], 2000),
          ),
        )
        .where(
          (s) => s.title.isNotEmpty && Uri.tryParse(s.url)?.scheme == 'https',
        )
        .toList(growable: false);
    if (data['isDemo'] is! bool) throw const FormatException('节目未声明来源');
    return Episode(
      requireString(data, 'id', 180),
      requireString(data, 'mode', 20),
      requireString(data, 'title', 300),
      data['isDemo'] as bool,
      optionalString(data['notice'], 1000),
      sources,
      segments,
    );
  }

  Episode withSegments(List<Segment> parts, {String? newNotice}) => Episode(
    id,
    mode,
    title,
    isDemo,
    newNotice ?? notice,
    sources,
    List.unmodifiable(parts),
  );
  Map<String, dynamic> toJson() => {
    'id': id,
    'mode': mode,
    'title': title,
    'isDemo': isDemo,
    'notice': notice,
    'sources': sources.map((s) => {'title': s.title, 'url': s.url}).toList(),
    'segments': segments.map((s) => s.toJson()).toList(),
  };
}
