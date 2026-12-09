import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:radio_every_day/audio/radio_audio.dart';
import 'package:radio_every_day/audio/speech_input.dart';

class Driver implements RadioSpeechDriver {
  Future<bool> permission = Future.value(true);
  int listens = 0, stops = 0;
  void Function(String, bool)? result;
  SpeechTextSink? status, error;
  @override
  Future<bool> prepare({
    required SpeechTextSink status,
    required SpeechTextSink error,
  }) {
    this.status = status;
    this.error = error;
    return permission;
  }

  @override
  Future<void> listen(void Function(String, bool) result) async {
    this.result = result;
    listens++;
    status?.call('listening');
  }

  @override
  Future<void> stop() async {
    stops++;
  }

  @override
  Future<void> cancel() async {}
}

void main() {
  test('sources accept only app assets or HTTPS URLs without credentials', () {
    bool allowed(String u) => isRadioAudioSource(Uri.parse(u));
    expect(allowed('asset:///assets/audio/theme.mp3'), true);
    expect(allowed('https://music.example/track?sig=signature'), true);
    for (final u in [
      'http://host/m.mp3',
      'asset://remote/assets/file',
      'file:///etc/hosts',
      'asset:///wrong/f.mp3',
      'https://secret@host/x',
      'asset:///assets/x%2Fy.mp3',
      'data:audio/mp3;base64,eA==',
    ]) {
      expect(allowed(u), false, reason: u);
    }
  });
  test('seek remains bounded but supports unknown durations', () {
    expect(
      boundedRadioPosition(const Duration(seconds: -1), null),
      Duration.zero,
    );
    expect(
      boundedRadioPosition(
        const Duration(seconds: 8),
        const Duration(seconds: 4),
      ),
      const Duration(seconds: 4),
    );
    expect(
      boundedRadioPosition(const Duration(seconds: 8), Duration.zero),
      const Duration(seconds: 8),
    );
  });
  test(
    'headset and app commands serialize; errors do not poison queue',
    () async {
      final commands = RadioCommandQueue(), gate = Completer<void>();
      final order = <String>[];
      final first = commands.run(() async {
        order.add('start');
        await gate.future;
        throw StateError('unavailable');
      });
      final failure = expectLater(first, throwsStateError);
      final next = commands.run(() async {
        order.add('next');
      });
      await Future<void>.delayed(Duration.zero);
      expect(order, ['start']);
      gate.complete();
      await Future.wait([failure, next]);
      expect(order, ['start', 'next']);
    },
  );
  late Driver driver;
  late NativeSpeechInput mic;
  late List<String> events;
  Future<void> listen() => mic.start(
    onPartial: (s) => events.add('draft:$s'),
    onFinal: (s) => events.add('send:$s'),
    onError: (s) => events.add('error:$s'),
    onDone: () => events.add('done'),
  );
  setUp(() {
    driver = Driver();
    mic = NativeSpeechInput(driver: driver);
    events = [];
  });
  tearDown(() => mic.dispose());
  test('permission arriving after button release does not start mic', () async {
    expect(driver.listens, 0);
    final permission = Completer<bool>();
    driver.permission = permission.future;
    final pending = listen();
    await Future<void>.delayed(Duration.zero);
    await mic.stop();
    permission.complete(true);
    await pending;
    expect(driver.listens, 0);
    expect(events, ['done']);
  });
  test(
    'stop never submits an intermediate; a prior canceled turn cannot send',
    () async {
      await listen();
      final old = driver.result!;
      old('旧草稿', false);
      await mic.cancel();
      await listen();
      old('迟到文本', true);
      driver.result!('慢一点', false);
      await mic.stop();
      driver.status!('done');
      expect(driver.stops, 1);
      expect(events, ['draft:旧草稿', 'draft:慢一点', 'done']);
    },
  );
  test('final goes out once; duplicate result or done ignored', () async {
    await listen();
    driver.result!('放轻松点', true);
    driver.result!('不重复', true);
    driver.status!('done');
    driver.status!('done');
    expect(events, ['send:放轻松点', 'done']);
  });
  test(
    'mic permission and network failures both leave keyboard path',
    () async {
      driver.permission = Future.value(false);
      await listen();
      expect(driver.listens, 0);
      expect(events.first, contains('键盘'));
      expect(events.last, 'done');
      events.clear();
      driver.permission = Future.value(true);
      await listen();
      driver.error!('error_network_timeout');
      driver.result!('迟到', true);
      expect(events.first, contains('连不上'));
      expect(events.length, 2);
    },
  );
  test('select Chinese locale and never pick a cloud TTS voice', () {
    expect(chooseChineseLocale(['en-US', 'zh-TW', 'zh_CN']), 'zh_CN');
    expect(chooseChineseLocale(['en_US']), null);
    expect(
      chooseLocalVoice([
        {'name': 'cloud', 'locale': 'zh_CN', 'network_required': '1'},
        {'name': 'unknown', 'locale': 'zh-CN'},
        {'name': 'local', 'locale': 'zh-TW', 'network_required': '0'},
      ], android: true)?['name'],
      'local',
    );
  });
}
