import 'dart:async';
import '../audio/radio_audio.dart';
import '../audio/speech_input.dart';
import '../ui/radio_ui.dart';
import 'episode.dart';
import 'repository.dart';

class ProgramController extends RadioUiController {
  ProgramController(
    this.audio,
    this.repo, {
    NativeSpeechInput? speech,
    DeviceVoice? voice,
  }) : speech = speech ?? NativeSpeechInput(),
       voice = voice ?? DeviceVoice() {
    play = audio.snapshot;
    sub = audio.snapshots.listen((s) {
      play = s;
      notify();
    });
    if (audio is RadioInterruptionSource) {
      interruptions = (audio as RadioInterruptionSource).systemInterruptions
          .listen((_) {
            resume = false;
          });
    }
  }
  final RadioAudioPort audio;
  final EpisodeRepository repo;
  final NativeSpeechInput speech;
  final DeviceVoice voice;
  late StreamSubscription<RadioPlayback> sub;
  StreamSubscription<void>? interruptions;
  late RadioPlayback play;
  Episode? ep;
  Episode? _serviceCopy;
  List<RadioCut> cuts = const [];
  bool busy = false,
      studio = false,
      resume = false,
      closed = false,
      background = false;
  int generation = 0, adjustment = 0, capture = 0, conversation = 0;
  String status = '', error = '', transcript = '', draft = '', reply = '';
  VoicePhase phase = VoicePhase.idle;
  final edits = RadioCommandQueue();
  Timer? again;
  void notify() {
    if (!closed) notifyListeners();
  }

  @override
  RadioSnapshot get state => RadioSnapshot(
    episodeTitle: ep?.title ?? '',
    cuts: cuts,
    index: ep == null ? -1 : play.index,
    playing: play.playing,
    busy: busy,
    ended: play.completed,
    position: play.position,
    duration: play.duration,
    status: status,
    error: error.isNotEmpty ? error : play.error ?? '',
    voicePhase: phase,
    transcript: transcript,
    studio: studio,
    sample: ep?.isDemo ?? true,
    headlines: ep?.sources.map((s) => s.title).toList() ?? const [],
    sources: ep?.sources.map((s) => s.url).toList() ?? const [],
    draft: draft,
    reply: reply,
    serviceUrl: repo.service,
  );
  void adopt(Episode value) {
    ep = value;
    cuts = List.unmodifiable(
      value.segments.indexed.map((pair) {
        final (i, s) = pair;
        return RadioCut(
          title: s.title,
          subtitle: s.artist,
          script: s.text,
          duration: s.duration,
          part: s.kind == 'song'
              ? RadioPart.song
              : i == value.segments.length - 1
              ? RadioPart.outro
              : RadioPart.host,
        );
      }),
    );
  }

  RadioClip clip(Segment s) => RadioClip(
    id: s.id,
    title: s.title,
    artist: s.artist,
    source: s.uri,
    duration: s.duration == Duration.zero ? null : s.duration,
  );
  String hint(Object e, String fallback) => e is RadioFailure
      ? e.message
      : e is FormatException
      ? '节目数据不正确。'
      : fallback;
  Future<void> safe(Future<void> Function() fn) async {
    try {
      await fn();
    } catch (e) {
      error = hint(e, '操作失败，请重试。');
    } finally {
      notify();
    }
  }

  Future<void> initialize() async {
    const url = String.fromEnvironment('RADIO_SERVICE_URL');
    if (url.isNotEmpty) {
      try {
        repo.configure(url, '');
      } catch (_) {
        error = '预设服务不可用。';
      }
    }
    await load(RadioOrigin.daily, autoplay: false, localOnly: true);
  }

  @override
  Future<void> configureService(String url, String sessionToken) async {
    try {
      repo.configure(url, sessionToken);
    } on RadioFailure catch (e) {
      error = e.message;
      notify();
      rethrow;
    }
    ++generation;
    ++adjustment;
    busy = false;
    await leaveStudio(false);
    draft = '';
    reply = '';
    error = '';
    status = url.trim().isEmpty ? '现在是离线模式。' : '服务已设置，下次创建节目时连接。';
    notify();
  }

  @override
  Future<void> start(RadioOrigin origin) async {
    await leaveStudio(false);
    await load(origin, autoplay: true);
  }

  Future<void> load(
    RadioOrigin origin, {
    String prompt = '',
    required bool autoplay,
    bool localOnly = false,
  }) async {
    repo.clearPreferences();
    final gen = ++generation;
    ++adjustment;
    busy = true;
    error = '';
    reply = '';
    notify();
    try {
      late Episode e;
      String? degraded;
      try {
        e = localOnly
            ? await repo.local(origin)
            : await repo.start(origin, prompt: prompt);
      } catch (f) {
        if (localOnly || repo.service.isEmpty) rethrow;
        degraded = hint(f, '服务暂时不可用。');
        e = await repo.local(origin);
      }
      await edits.run(() async {
        if (closed || gen != generation) return;
        await audio.loadQueue(
          e.segments.map(clip).toList(),
          autoplay: autoplay && !studio,
        );
        if (closed || gen != generation) return;
        adopt(e);
        _serviceCopy = e;
        play = audio.snapshot;
        status = e.notice;
        error = degraded == null ? '' : '$degraded 当前为离线样刊，不是实时节目。';
      });
    } catch (f) {
      if (gen == generation) error = hint(f, '节目无法加载，请重试。');
    } finally {
      if (gen == generation) {
        busy = false;
        notify();
      }
    }
  }

  @override
  Future<void> toggle() => safe(() async {
    if (studio || busy) return;
    if (ep == null) {
      await start(RadioOrigin.daily);
      return;
    }
    if (audio.snapshot.completed) {
      await audio.skipTo(0);
      await audio.play();
    } else if (audio.snapshot.playing) {
      await audio.pause();
    } else {
      await audio.play();
    }
  });
  @override
  Future<void> previous() => safe(() async {
    if (studio || busy || ep == null) return;
    final p = audio.snapshot;
    if (p.position > const Duration(seconds: 3) || p.index == 0) {
      await audio.seek(Duration.zero);
    } else {
      await audio.skipTo(p.index - 1);
    }
  });
  @override
  Future<void> next() => safe(() async {
    if (!studio &&
        !busy &&
        ep != null &&
        audio.snapshot.index + 1 < ep!.segments.length) {
      await audio.skipTo(audio.snapshot.index + 1);
    }
  });
  @override
  Future<void> skipHost() => safe(() async {
    if (studio || busy || ep == null) return;
    final parts = ep!.segments, i = audio.snapshot.index;
    if (i < 0 || i >= parts.length || parts[i].kind != 'host') return;
    final j = parts.indexWhere((s) => s.kind == 'song', i + 1);
    if (j >= 0) await audio.skipTo(j);
  });
  @override
  Future<void> seek(Duration position) => safe(() async {
    if (!studio && !busy && ep != null) await audio.seek(position);
  });
  @override
  Future<void> sendText(String text) async {
    final msg = text.trim();
    if (msg.isEmpty) return;
    if (msg.length > 500) {
      error = '留言请控制在 500 个字以内。';
      notify();
      return;
    }
    draft = '';
    error = '';
    if (studio) {
      await studioTurn(msg);
      return;
    }
    if (ep == null ||
        audio.snapshot.completed ||
        (!play.playing && play.position == Duration.zero && play.index == 0)) {
      await load(RadioOrigin.chat, prompt: msg, autoplay: true);
      return;
    }
    await adjust(msg);
  }

  Future<void> adjust(String msg) async {
    final old = ep;
    if (old == null) return;
    final gen = generation, ticket = ++adjustment;
    bool stale() => closed || generation != gen || adjustment != ticket;
    status = '正在安排下一首，当前节目照常播放。';
    notify();
    try {
      final i = audio.snapshot.index;
      if (i < 0 || i >= old.segments.length) return;
      final source = repo.service.isEmpty ? old : (_serviceCopy ?? old);
      var anchor = -1;
      for (var j = i; j >= 0 && anchor < 0; j--) {
        anchor = source.segments.indexWhere((s) => s.id == old.segments[j].id);
      }
      if (anchor < 0) throw RadioFailure('节目已变化，请重新选择一期。');
      final e = await repo.adjust(source, anchor, msg);
      if (stale()) return;
      // The server issues a NEW id per immutable queue revision. Validate the
      // acknowledged cursor rather than rejecting that legitimate new revision.
      if (e.segments.length <= anchor ||
          List.generate(
            anchor + 1,
            (n) => n,
          ).any((n) => e.segments[n].id != source.segments[n].id)) {
        throw RadioFailure('服务返回的节目单与当前节目不符，原节目继续。');
      }
      final upcoming = e.segments.skip(anchor + 1).toList();
      await edits.run(() async {
        for (var attempt = 0; attempt < 2; attempt++) {
          if (stale()) return;
          final now = audio.snapshot.index;
          if (now < 0 ||
              now >= old.segments.length ||
              audio.snapshot.completed) {
            status = '这期已结束，可以用留言开一档新节目。';
            return;
          }
          final prefix = old.segments.take(now + 1).toList(),
              ids = prefix.map((s) => s.id).toSet();
          final tail = upcoming.where((s) => ids.add(s.id)).toList();
          try {
            await audio.replaceUpcoming(
              tail.map(clip).toList(),
              afterId: prefix.last.id,
            );
          } on RadioQueueMoved {
            if (attempt == 0) continue;
            rethrow;
          }
          if (stale()) return;
          adopt(e.withSegments([...prefix, ...tail]));
          _serviceCopy = e;
          status = '已收到，从下一段开始调整。';
          return;
        }
      });
    } catch (f) {
      if (!stale()) {
        error = hint(f, '暂时不能调整，原节目继续。');
        status = '仍按原节目单播放。';
      }
    } finally {
      notify();
    }
  }

  @override
  Future<void> beginVoice() async {
    if (closed || background || phase != VoicePhase.idle) return;
    final c = ++capture;
    String result = '', partial = '';
    bool failed = false;
    draft = '';
    error = '';
    transcript = '';
    phase = VoicePhase.starting;
    notify();
    await speech.start(
      onPartial: (s) {
        if (c == capture) {
          partial = s;
          transcript = s;
          phase = VoicePhase.listening;
          notify();
        }
      },
      onFinal: (s) {
        if (c == capture) {
          result = s;
          transcript = s;
          notify();
        }
      },
      onError: (s) {
        if (c == capture) {
          failed = true;
          error = s;
          notify();
        }
      },
      onDone: () {
        if (c != capture || closed) return;
        phase = VoicePhase.idle;
        transcript = '';
        if (result.isNotEmpty && !failed && !background) {
          unawaited(sendText(result));
        } else if (partial.isNotEmpty) {
          draft = partial;
          status = '识别草稿尚未发送，请检查。';
        } else if (!failed) {
          status = '没有识别到内容，请重试或使用键盘。';
        }
        notify();
      },
    );
    if (c == capture && phase == VoicePhase.starting) {
      phase = VoicePhase.listening;
      notify();
    }
  }

  @override
  Future<void> finishVoice() async {
    if (phase != VoicePhase.listening && phase != VoicePhase.starting) return;
    phase = VoicePhase.processing;
    notify();
    await speech.stop();
  }

  @override
  Future<void> cancelVoice() async {
    ++capture;
    phase = VoicePhase.idle;
    transcript = '';
    notify();
    await speech.cancel();
  }

  @override
  Future<void> enterStudio() async {
    if (studio || closed || background) return;
    final t = ++conversation;
    resume = audio.snapshot.playing;
    studio = true;
    reply = '';
    error = '';
    notify();
    await safe(() async {
      if (resume) await audio.pause();
      await cancelVoice();
      if (t == conversation && studio) await beginVoice();
    });
  }

  Future<void> studioTurn(String msg) async {
    final t = ++conversation;
    again?.cancel();
    await cancelVoice();
    await voice.stop();
    bool stale() => closed || t != conversation || !studio || background;
    if (stale()) return;
    phase = VoicePhase.processing;
    notify();
    try {
      final parts = ep?.segments, i = audio.snapshot.index;
      final topic = parts != null && i >= 0 && i < parts.length
          ? parts[i].title
          : '';
      final line = await repo.chat(msg, topic);
      if (stale()) return;
      reply = line;
      phase = VoicePhase.speaking;
      notify();
      if (RegExp('下一首|接下来|后面|别放|想听|换首').hasMatch(msg)) unawaited(adjust(msg));
      await voice.speak(line);
      if (stale()) return;
      phase = VoicePhase.idle;
      notify();
      again = Timer(const Duration(milliseconds: 350), () {
        if (!stale()) unawaited(beginVoice());
      });
    } catch (e) {
      if (!stale()) {
        error = hint(e, '主持人暂时没有回应。');
        phase = VoicePhase.idle;
        notify();
      }
    }
  }

  Future<void> leaveStudio(bool allowResume) async {
    again?.cancel();
    ++conversation;
    final playAgain = allowResume && studio && resume && !background;
    repo.clearConversation();
    final wasStudio = studio;
    studio = false;
    resume = false;
    reply = '';
    await cancelVoice();
    if (wasStudio) await voice.stop();
    if (playAgain && !background) await safe(audio.play);
    notify();
  }

  @override
  Future<void> exitStudio() => leaveStudio(true);
  void backgrounded() {
    background = true;
    unawaited(leaveStudio(false));
  }

  void foregrounded() {
    background = false;
  }

  @override
  void dispose() {
    if (closed) return;
    closed = true;
    ++capture;
    ++conversation;
    ++generation;
    ++adjustment;
    again?.cancel();
    unawaited(sub.cancel());
    unawaited(interruptions?.cancel());
    unawaited(speech.dispose());
    unawaited(voice.dispose());
    unawaited(audio.dispose());
    repo.close();
    super.dispose();
  }
}
