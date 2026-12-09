import 'dart:async';

import 'package:audio_service/audio_service.dart';
import 'package:audio_session/audio_session.dart';
import 'package:just_audio/just_audio.dart' as ja;
import 'package:flutter/widgets.dart'
    show AppLifecycleState, WidgetsBinding, WidgetsBindingObserver;

/// A signed streaming URL stays in memory; it is never a notification ID.
class RadioClip {
  const RadioClip({
    required this.id,
    required this.title,
    required this.artist,
    required this.source,
    this.duration,
  });
  final String id;
  final String title;
  final String artist;
  final Uri source;
  final Duration? duration;
}

class RadioPlayback {
  const RadioPlayback({
    this.index = 0,
    this.position = Duration.zero,
    this.duration = Duration.zero,
    this.playing = false,
    this.buffering = false,
    this.completed = false,
    this.error,
  });
  final int index;
  final Duration position;
  final Duration duration;
  final bool playing;
  final bool buffering;
  final bool completed;
  final String? error;
}

abstract interface class RadioAudioPort {
  Stream<RadioPlayback> get snapshots;
  RadioPlayback get snapshot;
  Future<void> loadQueue(
    List<RadioClip> clips, {
    int index = 0,
    Duration position = Duration.zero,
    bool autoplay = false,
  });

  /// Replace *only* future segments. Current and previously heard clips stay put.
  Future<void> replaceUpcoming(List<RadioClip> clips, {String? afterId});
  Future<void> play();
  Future<void> pause();
  Future<void> seek(Duration position);
  Future<void> skipTo(int index);
  Future<void> stop();
  Future<void> dispose();
}

/// Optional OS interruption signal: an explicit studio should not automatically
/// resume a paused queue after an incoming call or disconnected headset.
abstract interface class RadioInterruptionSource {
  Stream<void> get systemInterruptions;
}

class RadioQueueMoved extends StateError {
  RadioQueueMoved() : super('节目已进入下一段，请重新计算后续队列。');
}

bool isRadioAudioSource(Uri uri) {
  if (uri.scheme == 'https') {
    return uri.host.isNotEmpty && uri.userInfo.isEmpty;
  }
  final parts = uri.pathSegments;
  return uri.scheme == 'asset' &&
      uri.host.isEmpty &&
      !uri.hasQuery &&
      !uri.hasFragment &&
      parts.length >= 2 &&
      parts.first == 'assets' &&
      parts.every(
        (s) =>
            s.isNotEmpty &&
            s != '.' &&
            s != '..' &&
            !s.contains('/') &&
            !s.contains('\\'),
      );
}

List<RadioClip> _checked(List<RadioClip> input) {
  final clips = List<RadioClip>.unmodifiable(input);
  final ids = <String>{};
  for (final clip in clips) {
    if (clip.id.trim().isEmpty ||
        !ids.add(clip.id) ||
        !isRadioAudioSource(clip.source)) {
      throw const FormatException('节目音频地址或片段标识无效。');
    }
  }
  return clips;
}

Duration boundedRadioPosition(Duration position, Duration? duration) =>
    position < Duration.zero
    ? Duration.zero
    : duration != null && duration > Duration.zero && position > duration
    ? duration
    : position;

/// Future holding a running mutation never poisons later commands.
class RadioCommandQueue {
  Future<void> _tail = Future<void>.value();
  Future<void> run(Future<void> Function() action) {
    final next = _tail.then((_) => action());
    _tail = next.then<void>((_) {}, onError: (Object _, StackTrace _) {});
    return next;
  }
}

abstract final class NativeRadioAudio {
  /// AudioService supports one handler per engine lifetime. Register first so
  /// a notification and the widget tree always drive the same player.
  static Future<RadioAudioPort>? _instance;
  static Future<RadioAudioPort> create() => _instance ??= _create();

  static Future<RadioAudioPort> _create() async {
    final session = await AudioSession.instance;
    final handler = await AudioService.init<_RadioHandler>(
      builder: () => _RadioHandler(session),
      config: const AudioServiceConfig(
        androidNotificationChannelId: 'radio.everyday.playback',
        androidNotificationChannelName: 'Radio EveryDay · 电台播放',
        androidNotificationIcon: 'mipmap/ic_launcher',
        androidResumeOnClick: true,
      ),
    );
    // just_audio handles focus loss, transient ducking and unplug events.
    await session.configure(const AudioSessionConfiguration.music());
    return handler;
  }
}

class _RadioHandler extends BaseAudioHandler
    with SeekHandler, WidgetsBindingObserver
    implements RadioAudioPort, RadioInterruptionSource {
  _RadioHandler(AudioSession session) {
    WidgetsBinding.instance.addObserver(this);
    _subs.add(
      session.interruptionEventStream.where((e) => e.begin).listen((_) {
        if (!_closed) _interruptions.add(null);
      }),
    );
    _subs.add(
      session.becomingNoisyEventStream.listen((_) {
        if (!_closed) _interruptions.add(null);
      }),
    );
    _subs.add(
      _player.playbackEventStream.listen((_) {
        _publishSystem();
        _publishUi();
      }),
    );
    _subs.add(
      _player.playingStream.listen((_) {
        _publishSystem();
        _publishUi();
      }),
    );
    _subs.add(
      _player.sequenceStateStream.listen((state) {
        // Source tags are authoritative even while a tail replacement is pending.
        final next = state.sequence.map((s) => s.tag as MediaItem).toList();
        queue.add(next);
        _publishMetadata();
      }),
    );
    _subs.add(
      _player.durationStream.listen((_) {
        _publishMetadata();
        _publishUi();
      }),
    );
    // Lock screen extrapolates progress from PlaybackState; it needs no
    // periodic Dart wakeup while the display is off.
    _syncTicker();
    _subs.add(_player.errorStream.listen((_) => _mediaFailure()));
  }

  static const _mediaError = '这段音频暂时无法播放，可以重试或跳到下一段。';
  final _player = ja.AudioPlayer();
  final _commands = RadioCommandQueue();
  final _updates = StreamController<RadioPlayback>.broadcast();
  final _interruptions = StreamController<void>.broadcast();
  @override
  Stream<void> get systemInterruptions => _interruptions.stream;
  final _subs = <StreamSubscription<dynamic>>[];
  String? _error;
  bool _closed = false;

  Timer? _positionTicker;
  void _syncTicker() {
    final life = WidgetsBinding.instance.lifecycleState;
    final shouldTick =
        !_closed &&
        _error == null &&
        (life == null || life == AppLifecycleState.resumed) &&
        _player.playing &&
        _player.processingState == ja.ProcessingState.ready;
    if (!shouldTick) {
      _positionTicker?.cancel();
      _positionTicker = null;
    } else {
      _positionTicker ??= Timer.periodic(const Duration(milliseconds: 250), (
        _,
      ) {
        if (_updates.hasListener) _publishUi();
      });
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _syncTicker();
    if (state == AppLifecycleState.resumed) _publishUi();
  }

  @override
  Stream<RadioPlayback> get snapshots => _updates.stream;
  @override
  RadioPlayback get snapshot {
    final state = _player.processingState;
    final terminal = state == ja.ProcessingState.completed;
    return RadioPlayback(
      index: _player.currentIndex ?? 0,
      position: _player.position,
      duration: _player.duration ?? mediaItem.value?.duration ?? Duration.zero,
      playing: _error == null && _player.playing && !terminal,
      buffering:
          _error == null &&
          (state == ja.ProcessingState.loading ||
              state == ja.ProcessingState.buffering),
      completed: terminal,
      error: _error,
    );
  }

  void _publishUi() {
    if (!_closed) _updates.add(snapshot);
  }

  void _publishMetadata() {
    if (_closed) return;
    final item = _player.sequenceState.currentSource?.tag as MediaItem?;
    final duration = _player.duration;
    final next = item != null && duration != null
        ? item.copyWith(duration: duration)
        : item;
    final prior = mediaItem.value;
    if (next != prior ||
        next?.duration != prior?.duration ||
        next?.title != prior?.title ||
        next?.artist != prior?.artist) {
      mediaItem.add(next);
    }
    _publishSystem();
    _publishUi();
  }

  void _publishSystem() {
    if (_closed) return;
    _syncTicker();
    final snap = snapshot;
    final state = _error != null
        ? AudioProcessingState.error
        : const {
            ja.ProcessingState.idle: AudioProcessingState.idle,
            ja.ProcessingState.loading: AudioProcessingState.loading,
            ja.ProcessingState.buffering: AudioProcessingState.buffering,
            ja.ProcessingState.ready: AudioProcessingState.ready,
            ja.ProcessingState.completed: AudioProcessingState.completed,
          }[_player.processingState]!;
    final controls = <MediaControl>[
      if (snap.index > 0) MediaControl.skipToPrevious,
      snap.playing ? MediaControl.pause : MediaControl.play,
      if (snap.index + 1 < _player.sequence.length) MediaControl.skipToNext,
    ];
    playbackState.add(
      PlaybackState(
        controls: controls,
        systemActions: const {MediaAction.seek},
        androidCompactActionIndices: List.generate(controls.length, (i) => i),
        playing: snap.playing,
        processingState: state,
        updatePosition: snap.position,
        bufferedPosition: _player.bufferedPosition,
        speed: _player.speed,
        queueIndex: _player.currentIndex,
        errorCode: _error == null ? null : 1,
        errorMessage: _error,
      ),
    );
  }

  ja.AudioSource _source(RadioClip c) {
    final tag = MediaItem(
      id: c.id,
      title: c.title,
      artist: c.artist,
      album: 'Radio EveryDay',
      duration: c.duration,
    );
    if (c.source.scheme == 'asset') {
      return ja.AudioSource.asset(c.source.pathSegments.join('/'), tag: tag);
    }
    return ja.AudioSource.uri(c.source, tag: tag);
  }

  void _mediaFailure() {
    if (_closed) return;
    _error = _mediaError;
    _publishSystem();
    _publishUi();
  }

  Future<void> _command(Future<void> Function() action) =>
      _commands.run(() async {
        if (_closed) return;
        try {
          await action();
        } on RadioQueueMoved {
          rethrow;
        } on FormatException {
          rethrow;
        } on ja.PlayerInterruptedException {
          // A newer OS transport request superseded loading.
        } catch (_) {
          _mediaFailure();
          // Do not leak signed upstream URLs into a dialog/log.
          throw StateError(_mediaError);
        }
      });

  @override
  Future<void> loadQueue(
    List<RadioClip> clips, {
    int index = 0,
    Duration position = Duration.zero,
    bool autoplay = false,
  }) {
    final next = _checked(clips);
    if (next.isNotEmpty && (index < 0 || index >= next.length)) {
      throw RangeError.index(index, next);
    }
    return _command(() async {
      // A new user-selected episode must never start because the previous
      // player's playWhenReady flag was still set.
      await _player.pause();
      _error = null;
      if (next.isEmpty) {
        await _player.stop();
        await _player.clearAudioSources();
        mediaItem.add(null);
        _publishSystem();
        _publishUi();
        return;
      }
      await _player.setAudioSources(
        next.map(_source).toList(),
        initialIndex: index,
        initialPosition: boundedRadioPosition(position, next[index].duration),
        preload: autoplay || next[index].source.scheme == 'asset',
      );
      if (autoplay) _start();
      _publishSystem();
      _publishUi();
    });
  }

  @override
  Future<void> replaceUpcoming(List<RadioClip> clips, {String? afterId}) {
    final next = _checked(clips);
    return _command(() async {
      final n = _player.sequence.length;
      if (n == 0) throw StateError('没有可调整的节目。');
      final index = _player.currentIndex ?? 0;
      if (afterId != null &&
          (_player.sequence[index].tag as MediaItem).id != afterId) {
        throw RadioQueueMoved();
      }
      final keep = index + 1;
      final prior = _player.sequence
          .take(keep)
          .map((s) => (s.tag as MediaItem).id)
          .toSet();
      if (next.any((e) => prior.contains(e.id))) {
        throw const FormatException('新片段标识与已播放队列重复。');
      }
      // Insert the replacement immediately after the live current source.
      // Even if that source finishes during mutation it advances into the
      // new programme, not a removed or reloaded copy of the current item.
      if (next.isNotEmpty) {
        await _player.insertAudioSources(keep, next.map(_source).toList());
      }
      if (keep < n) {
        await _player.removeAudioSourceRange(
          keep + next.length,
          n + next.length,
        );
      }
      _publishSystem();
      _publishUi();
    });
  }

  void _start() {
    // just_audio's play Future resolves at pause/EOF. Awaiting it here would
    // deadlock later controls behind it.
    unawaited(_player.play().catchError((Object _) => _mediaFailure()));
  }

  @override
  Future<void> play() => _command(() async {
    if (_player.sequence.isEmpty) return;
    if (_error != null) {
      _error = null;
      await _player.load();
    }
    if (_player.processingState == ja.ProcessingState.completed) {
      await _player.seek(Duration.zero, index: 0);
    }
    _start();
  });

  @override
  Future<void> pause() => _command(_player.pause);
  @override
  Future<void> seek(Duration position) => _command(() async {
    if (_player.sequence.isEmpty) return;
    await _player.seek(boundedRadioPosition(position, _player.duration));
  });
  @override
  Future<void> skipTo(int index) => skipToQueueItem(index);
  @override
  Future<void> skipToQueueItem(int index) => _command(() async {
    if (index < 0 || index >= _player.sequence.length) return;
    final wasComplete = _player.processingState == ja.ProcessingState.completed;
    // just_audio keeps playWhenReady true at EOF; never start unexpectedly.
    if (wasComplete) await _player.pause();
    _error = null;
    await _player.seek(Duration.zero, index: index);
    _publishSystem();
    _publishUi();
  });
  @override
  Future<void> skipToPrevious() => skipTo((_player.currentIndex ?? 0) - 1);
  @override
  Future<void> skipToNext() => skipTo((_player.currentIndex ?? 0) + 1);

  @override
  Future<void> stop() => _command(() async {
    await _player.stop();
    _error = null;
    await super.stop();
    _publishUi();
  });

  @override
  Future<void> dispose() => _commands.run(() async {
    if (_closed) return;
    _closed = true;
    WidgetsBinding.instance.removeObserver(this);
    _syncTicker();
    for (final sub in _subs) {
      await sub.cancel();
    }
    try {
      await _player.dispose();
      await super.stop();
    } finally {
      await _updates.close();
      await _interruptions.close();
    }
  });
}
