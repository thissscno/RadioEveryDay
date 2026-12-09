import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:radio_every_day/audio/radio_audio.dart';
import 'package:radio_every_day/core/controller.dart';
import 'package:radio_every_day/core/episode.dart';
import 'package:radio_every_day/core/repository.dart';
import 'package:radio_every_day/ui/radio_ui.dart';

class FakeAudio implements RadioAudioPort {
  final updates = StreamController<RadioPlayback>.broadcast(sync: true);
  List<RadioClip> clips = [];
  @override
  RadioPlayback snapshot = const RadioPlayback();
  @override
  Stream<RadioPlayback> get snapshots => updates.stream;
  void emit(int i, bool playing, {Duration? at}) {
    snapshot = RadioPlayback(
      index: i,
      position: at ?? Duration.zero,
      playing: playing,
      duration: clips.isEmpty
          ? Duration.zero
          : clips[i].duration ?? Duration.zero,
    );
    updates.add(snapshot);
  }

  @override
  Future<void> loadQueue(
    List<RadioClip> q, {
    int index = 0,
    Duration position = Duration.zero,
    bool autoplay = false,
  }) async {
    clips = q;
    emit(index, autoplay, at: position);
  }

  @override
  Future<void> replaceUpcoming(List<RadioClip> q, {String? afterId}) async {
    if (afterId != clips[snapshot.index].id) throw RadioQueueMoved();
    clips = [...clips.take(snapshot.index + 1), ...q];
  }

  @override
  Future<void> play() async =>
      emit(snapshot.index, true, at: snapshot.position);
  @override
  Future<void> pause() async =>
      emit(snapshot.index, false, at: snapshot.position);
  @override
  Future<void> seek(Duration at) async =>
      emit(snapshot.index, snapshot.playing, at: at);
  @override
  Future<void> skipTo(int index) async => emit(index, snapshot.playing);
  @override
  Future<void> stop() async => emit(0, false);
  @override
  Future<void> dispose() => updates.close();
}

class SlowRepository extends EpisodeRepository {
  SlowRepository() : super(loader: (s) => File(s).readAsString());
  final gate = Completer<void>();
  @override
  Future<Episode> adjust(Episode e, int i, String prompt) async {
    await gate.future;
    return super.adjust(e, i, prompt);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'all local modes map to real bundled media, not network placeholders',
    () async {
      final repo = EpisodeRepository(loader: (s) => File(s).readAsString());
      addTearDown(repo.close);
      for (final origin in RadioOrigin.values) {
        final e = await repo.local(origin);
        expect(e.isDemo, true);
        expect(e.segments.first.kind, 'host');
        expect(e.segments.last.kind, 'host');
        expect(
          e.segments.where((s) => s.kind == 'song').length,
          greaterThanOrEqualTo(3),
        );
        for (final s in e.segments) {
          expect(s.duration.inMilliseconds, greaterThan(0));
          expect(s.uri.scheme, 'asset');
          expect(
            await File(s.uri.path.substring(1)).length(),
            greaterThan(200),
          );
        }
      }
    },
  );
  test(
    'excluding one title preserves other tracks by the same artist, and subsequent edits remember it',
    () async {
      final repo = EpisodeRepository(loader: (s) => File(s).readAsString());
      addTearDown(repo.close);
      final e = await repo.local(RadioOrigin.daily);
      final changed = await repo.adjust(e, 1, '后面不要慢月，安静一点');
      final changedAgain = await repo.adjust(changed, 1, '深夜安静');
      for (final item in [changed, changedAgain]) {
        final future = item.segments
            .skip(2)
            .where((s) => s.kind == 'song')
            .toList();
        expect(future, isNotEmpty);
        expect(future.any((s) => s.title == '慢月'), false);
        expect(item.segments.last.kind, 'host');
      }
    },
  );
  test('credentials are never accepted over HTTP or inside a URL', () {
    final r = EpisodeRepository();
    addTearDown(r.close);
    for (final url in [
      'http://example.com',
      'https://user:pass@example.com',
      'https://example.com/?token=x',
      'file:///tmp',
    ]) {
      expect(() => r.configure(url, 'a'), throwsA(isA<RadioFailure>()));
    }
    r.configure('https://example.com/v1root/', 'temporary');
    expect(r.service, 'https://example.com/v1root');
    r.configure('', '');
    expect(r.service, isEmpty);
  });
  test('rejects untrusted file references from server data', () async {
    final raw = jsonDecode(
      await File('assets/program/daily.json').readAsString(),
    );
    raw['segments'][0]['audio'] = 'file:///etc/passwd';
    expect(() => Episode.decode(jsonEncode(raw)), throwsFormatException);
  });
  test(
    'fresh launch is quiet; skip host, seek and toggle retain native state',
    () async {
      final a = FakeAudio(),
          c = ProgramController(
            FakeAudio(),
            EpisodeRepository(loader: (s) => File(s).readAsString()),
          );
      addTearDown(c.dispose);
      addTearDown(a.dispose);
      await c.initialize();
      expect(c.state.playing, false);
      await c.toggle();
      expect(c.state.playing, true);
      await c.skipHost();
      expect(c.state.current!.part, RadioPart.song);
      await c.seek(const Duration(seconds: 6));
      await c.toggle();
      expect(c.state.playing, false);
      expect(c.state.position.inSeconds, 6);
    },
  );
  test(
    'late arrangement never rewinds or replaces the already playing clip',
    () async {
      final repo = SlowRepository(),
          a = FakeAudio(),
          c = ProgramController(a, repo);
      addTearDown(c.dispose);
      await c.initialize();
      await c.start(RadioOrigin.commute);
      await a.skipTo(1);
      final adjusting = c.sendText('后面安静一点');
      await a.skipTo(2);
      await a.seek(const Duration(seconds: 3));
      final keep = a.clips.take(3).map((s) => s.id).toList();
      repo.gate.complete();
      await adjusting;
      expect(a.clips.take(3).map((s) => s.id), keep);
      expect(c.state.index, 2);
      expect(c.state.position.inSeconds, 3);
      expect(c.state.playing, true);
    },
  );
}
