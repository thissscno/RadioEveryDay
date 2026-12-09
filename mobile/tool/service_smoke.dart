import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:radio_every_day/core/repository.dart';
import 'package:radio_every_day/core/controller.dart';
import 'package:radio_every_day/ui/radio_ui.dart';
import '../test/core/controller_test.dart' show FakeAudio;

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  // The widget test harness normally mocks all sockets with HTTP 400. This
  // opt-in integration test uses the real loopback TLS service and its cert.
  HttpOverrides.global = null;
  test(
    'bundled client and real HTTPS backend agree on new queue IDs and consecutive revisions',
    () async {
      final dir = Platform.environment['RADIO_SMOKE_CERT_DIR']!;
      final ctx = SecurityContext(withTrustedRoots: false)
        ..setTrustedCertificates('$dir/crt');
      final api = EpisodeRepository(
        client: HttpClient(context: ctx),
        loader: (s) => File(s).readAsString(),
      );
      final audio = FakeAudio(), controller = ProgramController(audio, api);
      addTearDown(controller.dispose);
      await controller.initialize();
      final port = File('$dir/port').readAsStringSync().trim();
      await controller.configureService(
        'https://127.0.0.1:$port',
        'temporary-local-test',
      );
      await controller.start(RadioOrigin.commute);
      expect(controller.state.error, isEmpty);
      expect(controller.state.sample, true);
      await controller.skipHost();
      await controller.seek(const Duration(seconds: 2));
      final current = audio.clips[audio.snapshot.index].id;
      await controller.sendText('下一首安静一点');
      expect(controller.state.error, isEmpty);
      await controller.sendText('后面不要慢月');
      expect(controller.state.error, isEmpty);
      expect(audio.clips[audio.snapshot.index].id, current);
      expect(controller.state.position.inSeconds, 2);
      expect(
        audio.clips.skip(audio.snapshot.index + 1).any((s) => s.title == '慢月'),
        false,
      );
      final reply = await api.chat('你好', '电台');
      expect(reply, startsWith('示例主持：'));
    },
  );
}
