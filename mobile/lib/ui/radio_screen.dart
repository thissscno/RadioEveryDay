import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'radio_composer.dart';
import 'radio_ink.dart';
import 'radio_panels.dart';
import 'radio_ui.dart';
import 'radio_settings.dart';

class RadioScreen extends StatefulWidget {
  const RadioScreen({super.key, required this.controller});
  final RadioUiController controller;
  @override
  State<RadioScreen> createState() => _RadioScreenState();
}

class _RadioScreenState extends State<RadioScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController sheet = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 270),
  );
  int tab = 0;
  bool collapsed = false;
  bool dragging = false;
  bool consent = false;
  bool hasPlayed = false;

  void observePlayback() {
    final state = widget.controller.state;
    if (state.playing || state.position > Duration.zero || state.ended) {
      hasPlayed = true;
    }
  }

  @override
  void initState() {
    super.initState();
    observePlayback();
    widget.controller.addListener(observePlayback);
  }

  @override
  void didUpdateWidget(RadioScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(observePlayback);
      hasPlayed = false;
      observePlayback();
      widget.controller.addListener(observePlayback);
    }
  }

  final composerKey = GlobalKey<RadioComposerState>();

  Future<void> act(Future<void> Function() fn) async {
    try {
      await fn();
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('这次操作没有完成，请重试。')));
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(observePlayback);
    sheet.dispose();
    super.dispose();
  }

  void settle(bool close) {
    if (close) {
      FocusManager.instance.primaryFocus?.unfocus();
      composerKey.currentState?.cancel();
    }
    setState(() {
      collapsed = close;
      dragging = false;
    });
    final end = close ? 1.0 : 0.0;
    if (MediaQuery.of(context).disableAnimations) {
      sheet.value = end;
    } else {
      sheet.animateTo(end, curve: Curves.easeOutCubic);
    }
  }

  void start(RadioOrigin origin) {
    composerKey.currentState?.cancel();
    setState(() => tab = 1);
    act(() => widget.controller.start(origin));
  }

  void switchTab(int target) {
    if (target == tab) return;
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() => tab = target);
  }

  Future<bool> askConsent() async {
    if (consent) return true;
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('允许语音输入？'),
        content: const Text('说话时才开启麦克风。设备的语音识别服务可能在线处理声音；不想使用语音，也可以直接打字。'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('暂不开启'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('同意并继续'),
          ),
        ],
      ),
    );
    if (!mounted) return false;
    if (yes == true) {
      consent = true;
      return true;
    }
    return false;
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: widget.controller,
    builder: (context, _) {
      final s = widget.controller.state;
      final media = MediaQuery.of(context);
      return Scaffold(
        backgroundColor: const Color(0xff090a0c),
        resizeToAvoidBottomInset: true,
        body: LayoutBuilder(
          builder: (ctx, box) {
            final h = box.maxHeight, w = box.maxWidth;
            final typing = media.viewInsets.bottom > 64;
            final spaceTop = math.min(h, media.padding.top);
            final short = typing || h < 420;
            final upper = short
                ? math.min(spaceTop + 3, h * .12)
                : math.min(math.max(h * .31, spaceTop + 100), h * .42);
            final lower = math.max(upper, h - 66 - media.padding.bottom);
            final inset = (w * .06).clamp(14.0, 28.0);
            return ClipRect(
              child: Stack(
                children: [
                  const Positioned.fill(
                    child: RepaintBoundary(
                      child: CustomPaint(painter: DottedSky()),
                    ),
                  ),
                  AnimatedBuilder(
                    animation: sheet,
                    builder: (context, _) {
                      final top = upper + (lower - upper) * sheet.value;
                      final expandedHero = collapsed && !dragging && !short;
                      return Stack(
                        children: [
                          if (!short)
                            Positioned(
                              top: spaceTop + 16,
                              left: inset,
                              right: inset,
                              child: Row(
                                children: [
                                  const AirMark(),
                                  const SizedBox(width: 12),
                                  const Expanded(
                                    child: Text(
                                      'Radio',
                                      maxLines: 1,
                                      style: TextStyle(
                                        color: paper,
                                        fontSize: 28,
                                        letterSpacing: 4.5,
                                        fontWeight: FontWeight.w400,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  ConstrainedBox(
                                    constraints: BoxConstraints(
                                      maxWidth: w * .40,
                                    ),
                                    child: DecoratedBox(
                                      decoration: BoxDecoration(
                                        color: mint.withAlpha(18),
                                        borderRadius: BorderRadius.circular(20),
                                        border: Border.all(
                                          color: mint.withAlpha(66),
                                        ),
                                      ),
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 9,
                                          vertical: 3,
                                        ),
                                        child: Text(
                                          s.sample ? '示例节目' : 'Radio EveryDay',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            color: mint,
                                            fontSize: 11,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          if (!short && !expandedHero && top > spaceTop + 105)
                            Positioned(
                              top: spaceTop + 63,
                              left: inset,
                              child: Text(
                                s.busy
                                    ? '准备节目中'
                                    : s.ended
                                    ? '本期已结束'
                                    : s.playing
                                    ? '●  正在播出'
                                    : hasPlayed && s.current != null
                                    ? '●  已暂停'
                                    : '●  等待开播',
                                style: const TextStyle(
                                  color: Color(0xffc3c5c4),
                                  fontSize: 13,
                                ),
                              ),
                            ),
                          if (!short)
                            Positioned(
                              top: math.max(
                                spaceTop + 82,
                                top - math.min(144.0, h * .16),
                              ),
                              left: inset,
                              right: inset,
                              bottom: math.max(0, h - top),
                              child: ExcludeSemantics(
                                child: AirWave(active: s.playing),
                              ),
                            ),
                          if (expandedHero)
                            Positioned(
                              top: spaceTop + 88,
                              left: inset,
                              right: inset,
                              bottom: h - top + math.min(98.0, h * .12),
                              child: SingleChildScrollView(
                                child: Column(
                                  children: [
                                    const SizedBox(height: 10),
                                    Text(
                                      s.episodeTitle.isEmpty
                                          ? 'ON AIR  /  RADIO EVERYDAY'
                                          : s.episodeTitle,
                                      textAlign: TextAlign.center,
                                      style: const TextStyle(
                                        color: mint,
                                        fontSize: 12,
                                        letterSpacing: 1.3,
                                      ),
                                    ),
                                    const SizedBox(height: 10),
                                    Text(
                                      s.current?.title ?? '今日电台',
                                      textAlign: TextAlign.center,
                                      style: const TextStyle(
                                        color: paper,
                                        fontSize: 33,
                                        fontWeight: FontWeight.w700,
                                        letterSpacing: -1,
                                      ),
                                    ),
                                    if (s.current != null)
                                      Text(
                                        s.current!.subtitle,
                                        textAlign: TextAlign.center,
                                        style: const TextStyle(
                                          color: Color(0xffc3c3c3),
                                          fontSize: 14,
                                        ),
                                      ),
                                    const SizedBox(height: 20),
                                    IconButton.filled(
                                      key: const ValueKey('hero-play'),
                                      tooltip: s.playing ? '暂停' : '播放',
                                      iconSize: 32,
                                      style: IconButton.styleFrom(
                                        backgroundColor: paper,
                                        foregroundColor: ink,
                                        minimumSize: const Size.square(68),
                                      ),
                                      onPressed: s.busy
                                          ? null
                                          : () => act(widget.controller.toggle),
                                      icon: Icon(
                                        s.playing
                                            ? Icons.pause_rounded
                                            : Icons.play_arrow_rounded,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          Positioned(
                            top: top,
                            left: 0,
                            right: 0,
                            bottom: 0,
                            child: Material(
                              color: paper,
                              clipBehavior: Clip.antiAlias,
                              shape: const RoundedRectangleBorder(
                                borderRadius: BorderRadius.vertical(
                                  top: Radius.circular(36),
                                ),
                              ),
                              child: Column(
                                children: [
                                  Semantics(
                                    button: true,
                                    label: collapsed ? '展开电台面板' : '收起电台面板',
                                    onTap: () => settle(!collapsed),
                                    child: GestureDetector(
                                      excludeFromSemantics: true,
                                      behavior: HitTestBehavior.opaque,
                                      onTap: () => settle(!collapsed),
                                      onVerticalDragStart: (_) {
                                        composerKey.currentState?.cancel();
                                        sheet.stop();
                                        setState(() => dragging = true);
                                      },
                                      onVerticalDragUpdate: (d) {
                                        if (lower > upper) {
                                          sheet.value =
                                              (sheet.value +
                                                      (d.primaryDelta ?? 0) /
                                                          (lower - upper))
                                                  .clamp(0.0, 1.0);
                                        }
                                      },
                                      onVerticalDragCancel: () =>
                                          settle(collapsed),
                                      onVerticalDragEnd: (d) {
                                        final v = d.primaryVelocity ?? 0;
                                        settle(
                                          v.abs() > 380
                                              ? v > 0
                                              : sheet.value > .5,
                                        );
                                      },
                                      child: SizedBox(
                                        key: const ValueKey('sheet-handle'),
                                        height: short ? 24 : 40,
                                        width: double.infinity,
                                        child: Center(
                                          child: Container(
                                            width: 44,
                                            height: 4,
                                            decoration: BoxDecoration(
                                              color: const Color(0xffa8aaa9),
                                              borderRadius:
                                                  BorderRadius.circular(3),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                  if (collapsed ||
                                      dragging ||
                                      sheet.value > .01)
                                    Expanded(
                                      child: ClipRect(
                                        child: Align(
                                          alignment: Alignment.topCenter,
                                          child: FittedBox(
                                            fit: BoxFit.scaleDown,
                                            child: Text(
                                              collapsed
                                                  ? '上滑找节目 · 点击展开'
                                                  : 'Radio EveryDay',
                                              style: const TextStyle(
                                                color: faded,
                                                fontSize: 12,
                                              ),
                                            ),
                                          ),
                                        ),
                                      ),
                                    )
                                  else
                                    Expanded(
                                      child: Padding(
                                        padding: EdgeInsets.only(
                                          bottom: media.padding.bottom,
                                        ),
                                        child: LayoutBuilder(
                                          builder: (ctx, inside) {
                                            final compressed =
                                                inside.maxHeight < 310 ||
                                                media.textScaler.scale(14) > 22;
                                            final nav = _Nav(
                                              tab: tab,
                                              onTab: switchTab,
                                              onSettings: () {
                                                composerKey.currentState
                                                    ?.cancel();
                                                showServiceSettings(
                                                  context,
                                                  widget.controller,
                                                  act,
                                                );
                                              },
                                            );
                                            final transport =
                                                (s.current != null &&
                                                        (hasPlayed ||
                                                            tab == 1)) ||
                                                    s.ended ||
                                                    s.busy
                                                ? RadioTransport(
                                                    state: s,
                                                    controller:
                                                        widget.controller,
                                                    act: act,
                                                  )
                                                : const SizedBox.shrink();
                                            final content = tab == 0
                                                ? DiscoveryPanel(
                                                    state: s,
                                                    onStart: start,
                                                    onChat: () {
                                                      composerKey.currentState
                                                          ?.keyboard();
                                                    },
                                                  )
                                                : RundownPanel(
                                                    state: s,
                                                    onDiscover: () =>
                                                        switchTab(0),
                                                    onReplay: () => act(
                                                      widget.controller.toggle,
                                                    ),
                                                  );
                                            final input = RadioComposer(
                                              key: composerKey,
                                              state: s,
                                              controller: widget.controller,
                                              act: act,
                                              consentGranted: () => consent,
                                              askConsent: askConsent,
                                              onSend: () {
                                                if (mounted) {
                                                  setState(() => tab = 1);
                                                }
                                              },
                                              compact: compressed,
                                            );
                                            if (inside.maxHeight < 155) {
                                              return ListView(
                                                padding: EdgeInsets.symmetric(
                                                  horizontal: inset,
                                                ),
                                                children: [
                                                  input,
                                                  nav,
                                                  transport,
                                                  content,
                                                ],
                                              );
                                            }
                                            return Column(
                                              children: [
                                                if (!compressed)
                                                  Padding(
                                                    padding:
                                                        EdgeInsets.symmetric(
                                                          horizontal: inset,
                                                        ),
                                                    child: transport,
                                                  ),
                                                if (!compressed)
                                                  Padding(
                                                    padding:
                                                        EdgeInsets.symmetric(
                                                          horizontal: inset,
                                                        ),
                                                    child: nav,
                                                  ),
                                                Expanded(
                                                  child: ListView(
                                                    key: PageStorageKey(
                                                      'program-tab-$tab-$compressed',
                                                    ),
                                                    padding:
                                                        EdgeInsets.fromLTRB(
                                                          inset,
                                                          2,
                                                          inset,
                                                          12,
                                                        ),
                                                    keyboardDismissBehavior:
                                                        ScrollViewKeyboardDismissBehavior
                                                            .onDrag,
                                                    children: [
                                                      if (compressed) nav,
                                                      if (compressed) transport,
                                                      content,
                                                    ],
                                                  ),
                                                ),
                                                input,
                                              ],
                                            );
                                          },
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      );
                    },
                  ),
                ],
              ),
            );
          },
        ),
      );
    },
  );
}

class _Nav extends StatelessWidget {
  const _Nav({
    required this.tab,
    required this.onTab,
    required this.onSettings,
  });
  final int tab;
  final ValueChanged<int> onTab;
  final VoidCallback onSettings;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 1, bottom: 9),
    child: Row(
      children: [
        DecoratedBox(
          decoration: BoxDecoration(
            color: panel,
            borderRadius: BorderRadius.circular(13),
          ),
          child: Padding(
            padding: const EdgeInsets.all(3),
            child: Row(
              children: [
                for (var i = 0; i < 2; i++)
                  Semantics(
                    selected: tab == i,
                    button: true,
                    child: Material(
                      color: tab == i ? paper : Colors.transparent,
                      elevation: tab == i ? 1 : 0,
                      shadowColor: Colors.black26,
                      borderRadius: BorderRadius.circular(10),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(10),
                        onTap: () => onTab(i),
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(
                            minHeight: 44,
                            minWidth: 58,
                          ),
                          child: Center(
                            child: Text(
                              i == 0 ? '电台' : '节目',
                              style: TextStyle(
                                fontSize: 14,
                                color: tab == i ? ink : faded,
                                fontWeight: tab == i
                                    ? FontWeight.w700
                                    : FontWeight.w400,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
        const Spacer(),
        IconButton(
          tooltip: '电台服务设置',
          onPressed: onSettings,
          icon: const Icon(Icons.tune_rounded, size: 19, color: faded),
        ),
      ],
    ),
  );
}
