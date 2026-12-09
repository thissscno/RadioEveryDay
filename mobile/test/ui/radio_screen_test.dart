import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:radio_every_day/ui/radio_screen.dart';
import 'package:radio_every_day/ui/radio_ui.dart';

class MockStation extends RadioUiController {
  @override
  RadioSnapshot state = const RadioSnapshot();
  int starts = 0, stops = 0, cancels = 0, entered = 0;
  List<String> messages = [];
  void update(RadioSnapshot value) {
    state = value;
    notifyListeners();
  }

  @override
  Future<void> configureService(String url, String sessionToken) async =>
      update(RadioSnapshot(serviceUrl: url));
  @override
  Future<void> start(RadioOrigin origin) async => update(
    const RadioSnapshot(
      episodeTitle: '下班节目',
      index: 0,
      cuts: [
        RadioCut(
          title: '把脚步放慢',
          subtitle: '主持人',
          part: RadioPart.host,
          script: '以一首歌收好今天。',
        ),
        RadioCut(title: '路上的光', subtitle: '原创新曲', part: RadioPart.song),
      ],
      playing: true,
      duration: Duration(seconds: 30),
    ),
  );
  @override
  Future<void> beginVoice() async {
    starts++;
    update(const RadioSnapshot(voicePhase: VoicePhase.listening));
  }

  @override
  Future<void> finishVoice() async {
    stops++;
    update(const RadioSnapshot());
  }

  @override
  Future<void> cancelVoice() async {
    cancels++;
    update(const RadioSnapshot());
  }

  @override
  Future<void> enterStudio() async {
    entered++;
    update(const RadioSnapshot(studio: true, voicePhase: VoicePhase.listening));
  }

  @override
  Future<void> exitStudio() async {
    update(const RadioSnapshot());
  }

  @override
  Future<void> sendText(String text) async {
    messages.add(text);
    await start(RadioOrigin.chat);
  }

  @override
  Future<void> toggle() async => start(RadioOrigin.daily);
  @override
  Future<void> next() async {}
  @override
  Future<void> previous() async {}
  @override
  Future<void> seek(Duration position) async {}
  @override
  Future<void> skipHost() async {}
}

Future<MockStation> boot(
  WidgetTester t, {
  Size size = const Size(390, 844),
  double scale = 1,
}) async {
  t.view.devicePixelRatio = 1;
  t.view.physicalSize = size;
  addTearDown(t.view.resetPhysicalSize);
  addTearDown(t.view.resetDevicePixelRatio);
  final station = MockStation();
  await t.pumpWidget(
    MaterialApp(
      home: Builder(
        builder: (ctx) => MediaQuery(
          data: MediaQuery.of(ctx).copyWith(
            disableAnimations: true,
            textScaler: TextScaler.linear(scale),
          ),
          child: RadioScreen(controller: station),
        ),
      ),
    ),
  );
  await t.pump();
  return station;
}

void main() {
  testWidgets('两页共用锚点，列表滚动不抬高抽屉', (t) async {
    await boot(t, size: const Size(320, 568));
    final handle = find.byKey(const ValueKey('sheet-handle'));
    final before = t.getTopLeft(handle).dy;
    await t.tap(find.text('节目').first);
    await t.pump();
    expect(t.getTopLeft(handle).dy, before);
    expect(find.text('节目单还是空的'), findsOneWidget);
    await t.tap(find.text('电台').first);
    await t.pump();
    await t.drag(find.text('给今天一个开场'), const Offset(0, -80));
    await t.pumpAndSettle();
    expect(t.getTopLeft(handle).dy, before);
    expect(t.takeException(), isNull);
    await t.tap(handle);
    await t.pumpAndSettle();
    expect(t.getTopLeft(handle).dy, greaterThan(before));
    expect(find.byKey(const ValueKey('hero-play')), findsOneWidget);
    await t.tap(handle);
    await t.pumpAndSettle();
    expect(t.getTopLeft(handle).dy, before);
  });
  testWidgets('麦克风先同意，短点、长按、上滑取消互不串线', (t) async {
    final s = await boot(t);
    final mic = find.byKey(const ValueKey('mic-gesture'));
    await t.tap(mic);
    await t.pumpAndSettle();
    expect(s.starts, 0);
    await t.tap(find.text('同意并继续'));
    await t.pumpAndSettle();
    expect(s.starts, 0);
    await t.pump(const Duration(seconds: 3));
    await t.pumpAndSettle();
    await t.tap(mic);
    await t.pump();
    expect(s.starts, 1);
    expect(s.stops, 0);
    await t.tap(mic);
    await t.pump();
    expect(s.stops, 1);
    final p = t.getCenter(mic);
    final g = await t.startGesture(p);
    await t.pump(const Duration(milliseconds: 450));
    await g.up(timeStamp: const Duration(milliseconds: 450));
    await t.pump();
    expect(s.starts, 2);
    expect(s.stops, 2);
    final swipe = await t.startGesture(p);
    await swipe.moveBy(const Offset(0, -70));
    await swipe.up();
    await t.pump();
    expect(s.cancels, 1);
    expect(s.stops, 2);
    expect(t.takeException(), isNull);
  });
  testWidgets('窄屏大字打字不误送，实时对话须确认', (t) async {
    final s = await boot(t, size: const Size(320, 568), scale: 1.6);
    await t.tap(find.byTooltip('切换键盘输入'));
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const ValueKey('radio-text')), '下一首来点轻快的');
    await t.tap(find.byTooltip('发送'));
    await t.pumpAndSettle();
    expect(s.messages, ['下一首来点轻快的']);
    await t.tap(find.text('实时对话'));
    await t.pumpAndSettle();
    expect(s.entered, 0);
    await t.tap(find.text('继续听节目'));
    await t.pumpAndSettle();
    expect(s.entered, 0);
    expect(t.takeException(), isNull);
  });
  testWidgets('在线地址禁止明文HTTP或嵌入凭据，离线无需令牌', (t) async {
    final s = await boot(t);
    await t.tap(find.byTooltip('电台服务设置'));
    await t.pumpAndSettle();
    await t.enterText(find.byType(TextField).first, 'http://example.com');
    await t.tap(find.text('应用'));
    await t.pumpAndSettle();
    expect(find.textContaining('请输入不含'), findsOneWidget);
    expect(s.state.serviceUrl, '');
    await t.enterText(
      find.byType(TextField).first,
      'https://radio.example.com',
    );
    await t.tap(find.text('应用'));
    await t.pumpAndSettle();
    expect(s.state.serviceUrl, 'https://radio.example.com');
  });
  testWidgets('键盘弹起不溢出，中文组合输入尚未确认时不发送', (t) async {
    final station = await boot(t, size: const Size(320, 568));
    await t.tap(find.byTooltip('切换键盘输入'));
    await t.pumpAndSettle();
    t.view.viewInsets = const FakeViewPadding(bottom: 260);
    addTearDown(t.view.resetViewInsets);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
    expect(
      find.byKey(const ValueKey('radio-text')).hitTestable(),
      findsOneWidget,
    );
    t.testTextInput.updateEditingValue(
      const TextEditingValue(
        text: 'hao',
        selection: TextSelection.collapsed(offset: 3),
        composing: TextRange(start: 0, end: 3),
      ),
    );
    await t.pump();
    await t.tap(find.byTooltip('发送'));
    await t.pump();
    expect(station.messages, isEmpty);
    await t.enterText(find.byKey(const ValueKey('radio-text')), '好天气');
    await t.tap(find.byTooltip('发送'));
    await t.pumpAndSettle();
    expect(station.messages, ['好天气']);
    expect(t.takeException(), isNull);
  });
  testWidgets('麦克风手势取消不发送，拒绝时键盘仍可用', (t) async {
    final station = await boot(t);
    final mic = find.byKey(const ValueKey('mic-gesture'));
    await t.tap(mic);
    await t.pumpAndSettle();
    await t.tap(find.text('暂不开启'));
    await t.pumpAndSettle();
    expect(station.starts, 0);
    await t.tap(mic);
    await t.pumpAndSettle();
    await t.tap(find.text('同意并继续'));
    await t.pumpAndSettle();
    final g = await t.startGesture(t.getCenter(mic));
    await t.pump();
    await g.cancel();
    await t.pump();
    expect(station.cancels, 1);
    expect(station.stops, 0);
    await t.tap(find.byTooltip('切换键盘输入'));
    await t.pumpAndSettle();
    expect(find.byKey(const ValueKey('radio-text')), findsOneWidget);
  });
}
