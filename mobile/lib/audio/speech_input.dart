import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:speech_to_text/speech_to_text.dart';

import 'radio_audio.dart' show RadioCommandQueue;

typedef SpeechTextSink = void Function(String);

/// The OS may send audio to the user's speech provider. Do not initialize
/// this driver at launch; the UI obtains explicit consent before start().
abstract interface class RadioSpeechDriver {
  Future<bool> prepare({
    required SpeechTextSink status,
    required SpeechTextSink error,
  });
  Future<void> listen(void Function(String, bool) result);
  Future<void> stop();
  Future<void> cancel();
}

class _SystemSpeech implements RadioSpeechDriver {
  final _stt = SpeechToText();
  String? _locale;
  SpeechTextSink? _error;
  SpeechTextSink? _status;

  @override
  Future<bool> prepare({
    required SpeechTextSink status,
    required SpeechTextSink error,
  }) async {
    _status = status;
    _error = error;
    final ready = await _stt.initialize(
      onStatus: (value) => _status?.call(value),
      onError: (e) => _error?.call(e.errorMsg),
      // Never submit an intermediate phrase synthesized by the plugin as a
      // final result. The UI can offer the partial as an editable draft.
      finalTimeout: Duration.zero,
      options: [SpeechToText.androidNoBluetooth],
    );
    if (ready && _locale == null) {
      final locales = await _stt.locales();
      final ids = locales.map((it) => it.localeId).toList();
      _locale = chooseChineseLocale(ids);
      if (_locale == null) return false;
    }
    return ready;
  }

  @override
  Future<void> listen(void Function(String, bool) result) async {
    await _stt.listen(
      listenOptions: SpeechListenOptions(
        localeId: _locale,
        listenFor: const Duration(seconds: 50),
        pauseFor: const Duration(seconds: 4),
        listenMode: ListenMode.dictation,
        cancelOnError: true,
        partialResults: true,
      ),
      onResult: (r) => result(r.recognizedWords, r.finalResult),
    );
  }

  @override
  Future<void> stop() => _stt.stop();
  @override
  Future<void> cancel() => _stt.cancel();
}

String? chooseChineseLocale(Iterable<String> ids) {
  String? firstChinese;
  for (final id in ids) {
    final locale = id.toLowerCase().replaceAll('_', '-');
    if (locale == 'zh' ||
        locale.startsWith('zh-') ||
        locale.startsWith('cmn-')) {
      firstChinese ??= id;
      if (locale.contains('-cn') || locale.contains('hans')) return id;
    }
  }
  return firstChinese;
}

String speechProblemHint(String code) {
  final value = code.toLowerCase();
  if (value.contains('permission') ||
      value.contains('not_allowed') ||
      value.contains('notallowed')) {
    return '没有麦克风或语音识别权限。你可以在系统设置中开启，也可以用键盘。';
  }
  if (value.contains('network') || value.contains('server')) {
    return '系统语音服务暂时连不上，可以用键盘输入。';
  }
  if (value.contains('no_match') || value.contains('timeout')) {
    return '没有听清，请再试一次，或用键盘输入。';
  }
  return '系统语音识别暂不可用，可以用键盘输入。';
}

class _Capture {
  _Capture(this.partial, this.finalText, this.error, this.done);
  final SpeechTextSink partial, finalText, error;
  final void Function() done;
  bool entered = false;
  bool recognized = false;
  bool finalSeen = false;
  Timer? guard;
}

/// Own one per application. Construction, navigation, and opening keyboard
/// never request microphone permission. No raw audio or transcript is stored.
class NativeSpeechInput {
  NativeSpeechInput({RadioSpeechDriver? driver})
    : _driver = driver ?? _SystemSpeech();
  final RadioSpeechDriver _driver;
  final _ops = RadioCommandQueue();
  _Capture? _current;
  bool _disposed = false;

  Future<void> start({
    required SpeechTextSink onPartial,
    required SpeechTextSink onFinal,
    required SpeechTextSink onError,
    required void Function() onDone,
  }) async {
    if (_disposed || _current != null) return;
    final c = _Capture(onPartial, onFinal, onError, onDone);
    _current = c;
    await _ops.run(() async {
      if (!identical(_current, c)) return;
      try {
        final available = await _driver.prepare(
          status: (status) {
            if (!identical(c, _current) || !c.entered) return;
            if (status == 'listening') c.recognized = true;
            if (status == 'done') _finish(c);
            if (status == 'notListening') {
              // Native releases the mic before delivering a final result.
              _watch(c, const Duration(seconds: 3), () => _finish(c));
            }
          },
          error: (message) {
            if (identical(c, _current)) {
              _fail(c, speechProblemHint(message));
            }
          },
        );
        // The user may release or cancel while Android/iOS permission UI
        // is open. Returning here ensures we don't start listening later.
        if (!identical(c, _current)) return;
        if (!available) {
          _fail(c, '没有可用的中文语音识别或麦克风权限，可以用键盘输入。');
          return;
        }
        c.entered = true;
        _watch(c, const Duration(seconds: 55), () {
          _cancelDriver();
          _finish(c);
        });
        await _driver.listen((text, finalResult) {
          if (!identical(c, _current) || c.finalSeen) return;
          final words = text.trim();
          c.recognized = true;
          if (finalResult) {
            c.finalSeen = true;
            if (words.isNotEmpty) c.finalText(words);
            // A few engines provide a final result but omit done.
            if (identical(c, _current)) {
              _watch(c, const Duration(seconds: 2), () => _finish(c));
            }
          } else if (words.isNotEmpty) {
            c.partial(words);
          }
        });
        if (identical(c, _current) && !c.recognized) {
          // Some engines fail to start without throwing or reporting status.
          _watch(c, const Duration(seconds: 10), () {
            if (!identical(c, _current)) return;
            if (c.recognized) {
              _watch(c, const Duration(seconds: 45), () {
                _cancelDriver();
                _finish(c);
              });
            } else {
              _cancelDriver();
              _fail(c, speechProblemHint('unavailable'));
            }
          });
        }
      } catch (_) {
        if (identical(_current, c)) {
          _cancelDriver();
          _fail(c, speechProblemHint('unavailable'));
        }
      }
    });
  }

  void _watch(_Capture c, Duration duration, void Function() f) {
    c.guard?.cancel();
    c.guard = Timer(duration, () {
      if (identical(_current, c)) f();
    });
  }

  void _finish(_Capture c) {
    if (!identical(_current, c)) return;
    c.guard?.cancel();
    _current = null;
    c.done();
  }

  void _fail(_Capture c, String hint) {
    if (!identical(_current, c)) return;
    c.guard?.cancel();
    _current = null;
    c.error(hint);
    c.done();
  }

  void _cancelDriver() {
    unawaited(
      _ops.run(() async {
        try {
          await _driver.cancel();
        } catch (_) {
          /* Already detached. */
        }
      }),
    );
  }

  /// Ask the recognizer to finish the current phrase. If permission is still
  /// pending, end it without capturing anything; never promote partials.
  Future<void> stop() async {
    final c = _current;
    if (c == null) return;
    if (!c.entered) {
      _finish(c);
      return;
    }
    await _ops.run(() async {
      if (!identical(c, _current)) return;
      try {
        await _driver.stop();
        if (identical(c, _current)) {
          _watch(c, const Duration(seconds: 3), () => _finish(c));
        }
      } catch (_) {
        _fail(c, speechProblemHint('unavailable'));
      }
    });
  }

  /// Cancel, including any permission dialog in flight, without submitting.
  Future<void> cancel() async {
    final c = _current;
    if (c == null) return;
    c.guard?.cancel();
    _current = null; // detach synchronously: late native callbacks are ignored
    if (c.entered) {
      await _ops.run(() async {
        try {
          await _driver.cancel();
        } catch (_) {
          /* Already detached. */
        }
      });
    }
  }

  Future<void> dispose() async {
    _disposed = true;
    await cancel();
  }
}

Map<String, String>? chooseLocalVoice(
  Iterable<dynamic> voices, {
  required bool android,
}) {
  final available = <Map<String, String>>[];
  for (final value in voices) {
    if (value is! Map) continue;
    final net = value['network_required']?.toString().toLowerCase();
    if (android && net != '0' && net != 'false') continue;
    if (value['name'] is! String || value['locale'] is! String) continue;
    available.add({
      'name': value['name'] as String,
      'locale': value['locale'] as String,
    });
  }
  final locale = chooseChineseLocale(available.map((e) => e['locale']!));
  if (locale == null) return null;
  return available.firstWhere((v) => v['locale'] == locale);
}

/// Optional device voice for *explicit* studio conversations. Missing local
/// Chinese voice is a text-only reply; no network synthesis fallback.
class DeviceVoice {
  final FlutterTts _tts = FlutterTts();
  int _generation = 0;
  bool _disposed = false;
  final _ops = RadioCommandQueue();

  Future<void> speak(String text) async {
    if (_disposed || text.trim().isEmpty) return;
    final ticket = ++_generation;
    Future<dynamic>? speaking;
    await _ops.run(() async {
      if (ticket != _generation) return;
      try {
        await _tts.stop();
        final voices = await _tts.getVoices;
        if (voices is! List || ticket != _generation) return;
        final voice = chooseLocalVoice(
          voices,
          android: defaultTargetPlatform == TargetPlatform.android,
        );
        if (voice == null) return;
        await _tts.awaitSpeakCompletion(true);
        final selected = await _tts.setVoice(voice);
        if (selected != 1 && selected != true) return;
        if (ticket != _generation) return;
        speaking = _tts.speak(text);
      } catch (_) {
        /* No available device voice: the text remains visible. */
      }
    });
    try {
      if (speaking != null) {
        await speaking!.timeout(const Duration(seconds: 40));
      }
    } catch (_) {
      if (ticket == _generation) await stop();
    }
  }

  Future<void> stop() async {
    ++_generation;
    await _ops.run(() async {
      try {
        await _tts.stop();
      } catch (_) {
        /* Already detached. */
      }
    });
  }

  Future<void> dispose() async {
    _disposed = true;
    await stop();
  }
}
