import 'dart:async';
import 'package:flutter/material.dart';
import 'radio_ink.dart';
import 'radio_panels.dart';
import 'radio_ui.dart';

class RadioComposer extends StatefulWidget {
  const RadioComposer({
    super.key,
    required this.state,
    required this.controller,
    required this.act,
    required this.consentGranted,
    required this.askConsent,
    required this.onSend,
    required this.compact,
  });
  final RadioSnapshot state;
  final RadioUiController controller;
  final ActionRunner act;
  final bool Function() consentGranted;
  final Future<bool> Function() askConsent;
  final VoidCallback onSend;
  final bool compact;
  @override
  State<RadioComposer> createState() => RadioComposerState();
}

class RadioComposerState extends State<RadioComposer>
    with WidgetsBindingObserver {
  final field = TextEditingController();
  final focus = FocusNode();
  bool typing = false,
      permissionPending = false,
      cancelled = false,
      ignorePointer = false,
      armed = false;
  bool sending = false;
  bool foreground = true;
  int? pointer;
  double downY = 0;
  Duration stamp = Duration.zero;
  int session = 0;
  RadioSnapshot get s => widget.state;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.detached ||
        state == AppLifecycleState.hidden) {
      foreground = false;
      cancel();
    } else if (state == AppLifecycleState.resumed) {
      foreground = true;
    }
  }

  @override
  void didUpdateWidget(RadioComposer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (s.voicePhase == VoicePhase.idle &&
        oldWidget.state.voicePhase != VoicePhase.idle) {
      armed = false;
    }
    if (s.draft.isNotEmpty && s.draft != oldWidget.state.draft) {
      typing = true;
      field.value = TextEditingValue(
        text: s.draft,
        selection: TextSelection.collapsed(offset: s.draft.length),
      );
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && foreground) focus.requestFocus();
      });
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    session++;
    field.dispose();
    focus.dispose();
    super.dispose();
  }

  void keyboard() {
    if (!mounted) return;
    _cancelMic();
    setState(() => typing = true);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && foreground) focus.requestFocus();
    });
  }

  void _cancelMic() {
    session++;
    final didArm =
        armed ||
        s.voicePhase == VoicePhase.starting ||
        s.voicePhase == VoicePhase.listening;
    armed = false;
    pointer = null;
    cancelled = false;
    if (didArm) unawaited(widget.act(widget.controller.cancelVoice));
  }

  void cancel() {
    if (!mounted) return;
    _cancelMic();
    if (s.studio) unawaited(widget.act(widget.controller.exitStudio));
  }

  Future<void> _consentOnly() async {
    if (permissionPending) return;
    permissionPending = true;
    await widget.askConsent();
    if (!mounted) return;
    permissionPending = false;
  }

  bool get recording =>
      s.voicePhase == VoicePhase.listening ||
      s.voicePhase == VoicePhase.starting;
  void _start() {
    if (armed || recording || !foreground || s.busy || s.studio) return;
    if (!widget.consentGranted()) {
      unawaited(_consentOnly());
      return;
    }
    armed = true;
    final token = ++session;
    unawaited(
      widget.act(widget.controller.beginVoice).whenComplete(() {
        if (mounted &&
            session == token &&
            !recording &&
            widget.controller.state.voicePhase == VoicePhase.idle) {
          setState(() => armed = false);
        }
      }),
    );
    if (mounted) setState(() {});
  }

  Future<void> _stop() async {
    if (!mounted) return;
    if (!armed && !recording) return;
    armed = false;
    session++;
    await widget.act(widget.controller.finishVoice);
  }

  void studioMic() {
    if (s.voicePhase == VoicePhase.idle) {
      unawaited(widget.act(widget.controller.beginVoice));
    } else if (recording) {
      unawaited(widget.act(widget.controller.finishVoice));
    }
  }

  void tapVoice() {
    if (armed || recording) {
      unawaited(_stop());
    } else {
      _start();
    }
  }

  void down(PointerDownEvent e) {
    if (pointer != null ||
        e.buttons != 1 ||
        s.busy ||
        s.studio ||
        s.voicePhase == VoicePhase.processing) {
      return;
    }
    pointer = e.pointer;
    stamp = e.timeStamp;
    downY = e.position.dy;
    cancelled = false;
    if (armed || recording) {
      ignorePointer = true;
      unawaited(_stop());
      return;
    }
    if (!widget.consentGranted()) {
      ignorePointer = true;
      unawaited(_consentOnly());
      return;
    }
    ignorePointer = false;
    _start();
  }

  void move(PointerMoveEvent e) {
    if (e.pointer == pointer &&
        !ignorePointer &&
        !cancelled &&
        downY - e.position.dy > 50) {
      _cancelMic();
      if (mounted) setState(() => cancelled = true);
    }
  }

  void up(PointerUpEvent e) {
    if (pointer != e.pointer) return;
    pointer = null;
    if (ignorePointer) {
      ignorePointer = false;
      return;
    }
    if (!cancelled &&
        e.timeStamp - stamp >= const Duration(milliseconds: 300)) {
      unawaited(_stop());
    }
    if (mounted) setState(() => cancelled = false);
  }

  Future<void> send() async {
    if (field.value.composing.isValid && !field.value.composing.isCollapsed) {
      return;
    }
    final msg = field.text.trim();
    if (msg.isEmpty || s.busy || sending) return;
    setState(() => sending = true);
    try {
      await widget.act(() => widget.controller.sendText(msg));
    } finally {
      if (mounted) setState(() => sending = false);
    }
    if (!mounted) return;
    if (widget.controller.state.error.isNotEmpty) return;
    if (field.text.trim() == msg) field.clear();
    focus.unfocus();
    widget.onSend();
  }

  Future<void> studio() async {
    if (s.studio) {
      await widget.act(widget.controller.exitStudio);
      return;
    }
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('进入实时对话？'),
        content: Text(
          '当前节目会暂停。你说一句，主持人答一句；退出后回到原来的播放位置。'
          '${s.serviceUrl.isEmpty ? '当前为离线示例主持，不会连接在线 AI。' : ''}',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('继续听节目'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('进入对话'),
          ),
        ],
      ),
    );
    if (!mounted || ok != true || !foreground) return;
    if (!widget.consentGranted() && !await widget.askConsent()) return;
    if (!mounted || !foreground) return;
    _cancelMic();
    focus.unfocus();
    setState(() => typing = false);
    await widget.act(widget.controller.enterStudio);
  }

  @override
  Widget build(BuildContext context) {
    final compact = widget.compact;
    final phase = s.voicePhase;
    final caption = s.error.isNotEmpty
        ? s.error
        : s.transcript.isNotEmpty && (recording || s.studio)
        ? s.transcript
        : s.studio && s.reply.isNotEmpty
        ? s.reply
        : s.status;
    final voiceLabel = cancelled
        ? '已取消'
        : s.studio
        ? switch (phase) {
            VoicePhase.listening => '正在听你说',
            VoicePhase.speaking => '主持人说话中',
            VoicePhase.idle => '点按继续说',
            VoicePhase.processing => '正在回应',
            VoicePhase.starting => '开启麦克风…',
          }
        : phase == VoicePhase.processing
        ? '正在识别'
        : armed || recording
        ? '正在听 · 点按结束'
        : '按住说话';
    final hint = s.studio
        ? '不想开口？可以切换打字'
        : armed || recording
        ? '松手结束长按 · 上滑取消'
        : '短按开始，再点停止';
    return DecoratedBox(
      decoration: const BoxDecoration(
        color: paper,
        border: Border(top: BorderSide(color: line)),
      ),
      child: Padding(
        padding: EdgeInsets.fromLTRB(14, 2, 14, compact ? 3 : 7),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (caption.isNotEmpty)
              Semantics(
                liveRegion: true,
                child: InkWell(
                  onTap: () => showDialog<void>(
                    context: context,
                    builder: (ctx) => AlertDialog(
                      title: Text(s.error.isEmpty ? '电台消息' : '操作提示'),
                      content: SingleChildScrollView(
                        child: SelectableText(caption),
                      ),
                      actions: [
                        TextButton(
                          onPressed: () => Navigator.pop(ctx),
                          child: const Text('知道了'),
                        ),
                      ],
                    ),
                  ),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        caption,
                        maxLines: compact ? 1 : 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12,
                          color: s.error.isEmpty ? faded : ink,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            Row(
              children: [
                Expanded(
                  child: Text(
                    s.studio
                        ? '主持人直播间'
                        : typing
                        ? '写给主持人'
                        : hint,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 11, color: faded),
                  ),
                ),
                TextButton.icon(
                  onPressed: s.busy ? null : studio,
                  style: TextButton.styleFrom(
                    foregroundColor: s.studio ? ink : faded,
                    minimumSize: Size(44, compact ? 32 : 36),
                    tapTargetSize: MaterialTapTargetSize.padded,
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                  ),
                  icon: Icon(
                    s.studio ? Icons.close : Icons.headset_mic_outlined,
                    size: 15,
                  ),
                  label: Text(
                    s.studio ? '退出对话' : '实时对话',
                    style: const TextStyle(fontSize: 12),
                  ),
                ),
              ],
            ),
            if (typing)
              Row(
                children: [
                  IconButton(
                    tooltip: '切换语音输入',
                    onPressed: () {
                      focus.unfocus();
                      setState(() => typing = false);
                    },
                    icon: const Icon(Icons.mic_none_rounded),
                  ),
                  Expanded(
                    child: TextField(
                      key: const ValueKey('radio-text'),
                      controller: field,
                      focusNode: focus,
                      textInputAction: TextInputAction.send,
                      minLines: 1,
                      maxLines: 1,
                      maxLength: 500,
                      onSubmitted: (_) => send(),
                      style: const TextStyle(fontSize: 15, color: ink),
                      decoration: InputDecoration(
                        filled: true,
                        fillColor: panel,
                        counterText: '',
                        isDense: true,
                        hintText: '说说此刻的心情…',
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 12,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(20),
                          borderSide: BorderSide.none,
                        ),
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: '发送',
                    onPressed: s.busy || sending ? null : send,
                    icon: const Icon(Icons.arrow_upward_rounded),
                  ),
                ],
              )
            else
              LayoutBuilder(
                builder: (ctx, b) {
                  final w = b.maxWidth;
                  return Row(
                    children: [
                      const SizedBox(width: 44),
                      Expanded(
                        child: Align(
                          child: Semantics(
                            button: true,
                            label: voiceLabel,
                            onTap: s.busy
                                ? null
                                : s.studio
                                ? studioMic
                                : tapVoice,
                            child: FocusableActionDetector(
                              enabled: !s.busy,
                              actions: <Type, Action<Intent>>{
                                ActivateIntent: CallbackAction<ActivateIntent>(
                                  onInvoke: (_) {
                                    if (s.studio) {
                                      studioMic();
                                    } else {
                                      tapVoice();
                                    }
                                    return null;
                                  },
                                ),
                              },
                              child: Listener(
                                onPointerDown: s.studio ? null : down,
                                onPointerMove: s.studio ? null : move,
                                onPointerUp: s.studio ? null : up,
                                onPointerCancel: (_) {
                                  _cancelMic();
                                  if (mounted) setState(() {});
                                },
                                child: GestureDetector(
                                  excludeFromSemantics: true,
                                  onTap: s.studio ? studioMic : null,
                                  child: Container(
                                    key: const ValueKey('mic-gesture'),
                                    constraints: BoxConstraints(
                                      maxWidth: (w - 90).clamp(1.0, 230.0),
                                      minHeight: 46,
                                    ),
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 12,
                                      vertical: 5,
                                    ),
                                    decoration: BoxDecoration(
                                      color: ink,
                                      borderRadius: BorderRadius.circular(30),
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Icon(
                                          armed || recording
                                              ? Icons.graphic_eq
                                              : Icons.mic_none_rounded,
                                          color: paper,
                                          size: 20,
                                        ),
                                        const SizedBox(width: 6),
                                        Flexible(
                                          child: Text(
                                            voiceLabel,
                                            maxLines: 2,
                                            textAlign: TextAlign.center,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              color: paper,
                                              fontSize: 15,
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                      SizedBox(
                        width: 44,
                        child: IconButton(
                          tooltip: '切换键盘输入',
                          onPressed: keyboard,
                          icon: const Icon(Icons.keyboard_outlined, size: 22),
                        ),
                      ),
                    ],
                  );
                },
              ),
          ],
        ),
      ),
    );
  }
}
