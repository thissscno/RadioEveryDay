import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'audio/radio_audio.dart';
import 'core/controller.dart';
import 'core/repository.dart';
import 'ui/radio_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const RadioApp());
}

class RadioApp extends StatefulWidget {
  const RadioApp({super.key});
  @override
  State<RadioApp> createState() => _RadioAppState();
}

class _RadioAppState extends State<RadioApp> with WidgetsBindingObserver {
  ProgramController? controller;
  bool error = false;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(_boot());
  }

  Future<void> _boot() async {
    try {
      final port = await NativeRadioAudio.create();
      if (!mounted) return;
      final c = ProgramController(port, EpisodeRepository());
      setState(() {
        controller = c;
        error = false;
      });
      await c.initialize();
    } catch (_) {
      if (mounted) setState(() => error = true);
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden) {
      controller?.backgrounded();
    }
    if (state == AppLifecycleState.resumed) controller?.foregrounded();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Radio EveryDay',
    debugShowCheckedModeBanner: false,
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    supportedLocales: const [Locale('zh', 'CN'), Locale('en')],
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff151515)),
      useMaterial3: true,
      fontFamilyFallback: const ['PingFang SC', 'Noto Sans CJK SC'],
    ),
    home: controller != null
        ? RadioScreen(controller: controller!)
        : Scaffold(
            backgroundColor: const Color(0xff101010),
            body: Center(
              child: error
                  ? Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Text(
                          '无法启动系统播放器',
                          style: TextStyle(color: Colors.white),
                        ),
                        TextButton(onPressed: _boot, child: const Text('重试')),
                      ],
                    )
                  : const CircularProgressIndicator(color: Colors.white),
            ),
          ),
  );
}
