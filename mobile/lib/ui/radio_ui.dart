import 'package:flutter/foundation.dart';

/// Presentation-only contract. No platform calls or secrets in the widgets.
enum RadioOrigin { daily, commute, night, chat }

enum VoicePhase { idle, starting, listening, processing, speaking }

enum RadioPart { host, song, outro }

@immutable
class RadioCut {
  const RadioCut({
    required this.title,
    required this.subtitle,
    required this.part,
    this.script = '',
    this.duration = Duration.zero,
  });
  final String title, subtitle, script;
  final RadioPart part;
  final Duration duration;
}

@immutable
class RadioSnapshot {
  const RadioSnapshot({
    this.episodeTitle = '',
    this.cuts = const [],
    this.index = -1,
    this.playing = false,
    this.busy = false,
    this.ended = false,
    this.position = Duration.zero,
    this.duration = Duration.zero,
    this.status = '',
    this.error = '',
    this.voicePhase = VoicePhase.idle,
    this.transcript = '',
    this.studio = false,
    this.sample = true,
    this.headlines = const [],
    this.sources = const [],
    this.draft = '',
    this.reply = '',
    this.serviceUrl = '',
  });
  final String episodeTitle,
      status,
      error,
      transcript,
      draft,
      reply,
      serviceUrl;
  final List<String> headlines, sources;
  final List<RadioCut> cuts;
  final int index;
  final bool playing, busy, ended, studio, sample;
  final VoicePhase voicePhase;
  final Duration position, duration;
  RadioCut? get current =>
      index < 0 || index >= cuts.length ? null : cuts[index];
}

abstract class RadioUiController extends ChangeNotifier {
  RadioSnapshot get state;
  Future<void> configureService(String url, String sessionToken);
  Future<void> start(RadioOrigin origin);
  Future<void> toggle();
  Future<void> previous();
  Future<void> next();
  Future<void> skipHost();
  Future<void> seek(Duration position);
  Future<void> sendText(String text);
  Future<void> beginVoice();
  Future<void> finishVoice();
  Future<void> cancelVoice();
  Future<void> enterStudio();
  Future<void> exitStudio();
}
