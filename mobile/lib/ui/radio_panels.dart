import 'package:flutter/material.dart';
import 'radio_ui.dart';
import 'radio_ink.dart';

typedef ActionRunner = Future<void> Function(Future<void> Function());
String clockText(Duration duration) {
  final s = duration.inSeconds.clamp(0, 359999);
  return '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
}

BoxDecoration get frame => BoxDecoration(
  color: panel,
  borderRadius: BorderRadius.circular(20),
  border: Border.all(color: line),
);

class DiscoveryPanel extends StatelessWidget {
  const DiscoveryPanel({
    super.key,
    required this.state,
    required this.onStart,
    required this.onChat,
  });
  final RadioSnapshot state;
  final ValueChanged<RadioOrigin> onStart;
  final VoidCallback onChat;
  @override
  Widget build(BuildContext context) {
    final highlights = state.headlines.isNotEmpty
        ? state.headlines.take(3).toList()
        : const <String>[];
    final offline = state.serviceUrl.isEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DecoratedBox(
          decoration: frame,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        '今日电台',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: ink,
                        ),
                      ),
                    ),
                    _Tag(offline ? '本地样刊' : '已连接配置'),
                  ],
                ),
                const SizedBox(height: 7),
                Text(
                  offline ? '给今天一个开场' : '从今天的新闻开始',
                  style: const TextStyle(
                    fontSize: 25,
                    fontWeight: FontWeight.w800,
                    color: ink,
                    height: 1.19,
                    letterSpacing: -.8,
                  ),
                ),
                const SizedBox(height: 12),
                if (highlights.isEmpty)
                  Text(
                    offline
                        ? '一段主持开场，几首原创小曲。在没有网络的地方，也能听完一档节目。'
                        : '听一份今日简报，再让主持人把话题接进下一首歌。',
                    style: const TextStyle(
                      fontSize: 14,
                      color: faded,
                      height: 1.55,
                    ),
                  ),
                for (var i = 0; i < highlights.length; i++)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 5),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '0${i + 1}',
                          style: const TextStyle(
                            fontSize: 11,
                            color: faded,
                            height: 1.75,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            highlights[i],
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: ink,
                              height: 1.4,
                              fontSize: 14,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                const SizedBox(height: 11),
                PaperButton(
                  solid: true,
                  label: '开播今日电台',
                  icon: Icons.play_arrow_rounded,
                  onPressed: state.busy
                      ? null
                      : () => onStart(RadioOrigin.daily),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 20),
        const _Caption(title: '场景电台', aside: '选一个，即开播'),
        const SizedBox(height: 8),
        LayoutBuilder(
          builder: (context, box) {
            final a = _Scene(
              title: '下班路上',
              detail: '把工作的节奏留在门口',
              icon: Icons.directions_bus_outlined,
              onTap: state.busy ? null : () => onStart(RadioOrigin.commute),
            );
            final b = _Scene(
              title: '深夜独处',
              detail: '留一盏灯，让声音轻一点',
              icon: Icons.nights_stay_outlined,
              onTap: state.busy ? null : () => onStart(RadioOrigin.night),
            );
            if (box.maxWidth < 245 ||
                MediaQuery.textScalerOf(context).scale(14) > 21) {
              return Column(children: [a, const SizedBox(height: 8), b]);
            }
            return Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: a),
                const SizedBox(width: 9),
                Expanded(child: b),
              ],
            );
          },
        ),
        const SizedBox(height: 16),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            onPressed: onChat,
            icon: const Icon(Icons.chat_bubble_outline_rounded, size: 16),
            label: const Text('也可以从一句心情聊起'),
            style: TextButton.styleFrom(foregroundColor: faded),
          ),
        ),
      ],
    );
  }
}

class _Caption extends StatelessWidget {
  const _Caption({required this.title, required this.aside});
  final String title, aside;
  @override
  Widget build(BuildContext context) => Wrap(
    alignment: WrapAlignment.spaceBetween,
    crossAxisAlignment: WrapCrossAlignment.center,
    spacing: 9,
    children: [
      Text(
        title,
        style: const TextStyle(
          fontWeight: FontWeight.w700,
          fontSize: 16,
          color: ink,
        ),
      ),
      Text(aside, style: const TextStyle(fontSize: 12, color: faded)),
    ],
  );
}

class _Tag extends StatelessWidget {
  const _Tag(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      border: Border.all(color: const Color(0xffcecfcc)),
      borderRadius: BorderRadius.circular(5),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
      child: Text(text, style: const TextStyle(fontSize: 10, color: faded)),
    ),
  );
}

class _Scene extends StatelessWidget {
  const _Scene({
    required this.title,
    required this.detail,
    required this.icon,
    required this.onTap,
  });
  final String title, detail;
  final IconData icon;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Material(
    color: panel,
    shape: RoundedRectangleBorder(
      side: const BorderSide(color: line),
      borderRadius: BorderRadius.circular(16),
    ),
    clipBehavior: Clip.antiAlias,
    child: InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.all(13),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: ink, size: 18),
            const SizedBox(height: 5),
            Text(
              title,
              style: const TextStyle(
                fontWeight: FontWeight.w700,
                fontSize: 15,
                color: ink,
              ),
            ),
            Text(
              detail,
              style: const TextStyle(color: faded, fontSize: 12, height: 1.45),
            ),
          ],
        ),
      ),
    ),
  );
}

class RundownPanel extends StatelessWidget {
  const RundownPanel({
    super.key,
    required this.state,
    required this.onDiscover,
    required this.onReplay,
  });
  final RadioSnapshot state;
  final VoidCallback onDiscover, onReplay;
  @override
  Widget build(BuildContext context) {
    final s = state, cut = s.current;
    if (s.cuts.isEmpty && !s.busy) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 20),
        child: Column(
          children: [
            const Icon(Icons.graphic_eq_rounded, size: 30, color: faded),
            const SizedBox(height: 12),
            const Text(
              '节目单还是空的',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w700,
                color: ink,
              ),
            ),
            const SizedBox(height: 4),
            const Text(
              '选个场景，或告诉主持人你现在的心情。',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 14, color: faded),
            ),
            const SizedBox(height: 14),
            PaperButton(
              label: '去选电台',
              icon: Icons.radio_outlined,
              onPressed: onDiscover,
            ),
          ],
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (s.busy && cut == null)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 24),
            child: Center(child: Text('正在编排节目…')),
          ),
        if (s.episodeTitle.isNotEmpty)
          Text(
            s.episodeTitle,
            style: const TextStyle(
              fontSize: 23,
              fontWeight: FontWeight.w800,
              color: ink,
              height: 1.22,
              letterSpacing: -.5,
            ),
          ),
        if (s.sample)
          const Align(
            alignment: Alignment.centerLeft,
            child: Padding(
              padding: EdgeInsets.only(top: 6),
              child: _Tag('示例节目'),
            ),
          ),
        if (cut != null && cut.script.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 14),
            child: DecoratedBox(
              decoration: frame,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      cut.part == RadioPart.song ? '本段介绍' : '主持手记',
                      style: const TextStyle(
                        color: faded,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 6),
                    SelectableText(
                      cut.script,
                      style: const TextStyle(
                        fontSize: 15,
                        height: 1.55,
                        color: ink,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        if (s.sources.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: ExpansionTile(
              tilePadding: EdgeInsets.zero,
              title: const Text(
                '本期来源',
                style: TextStyle(color: faded, fontSize: 13),
              ),
              children: s.sources
                  .map(
                    (t) => Align(
                      alignment: Alignment.centerLeft,
                      child: SelectableText(
                        t,
                        style: const TextStyle(fontSize: 12, color: faded),
                      ),
                    ),
                  )
                  .toList(),
            ),
          ),
        const SizedBox(height: 18),
        _Caption(title: '节目单', aside: '${s.cuts.length} 个片段'),
        for (var i = 0; i < s.cuts.length; i++)
          Semantics(
            selected: i == s.index && !s.ended,
            child: Container(
              decoration: const BoxDecoration(
                border: Border(bottom: BorderSide(color: line)),
              ),
              padding: const EdgeInsets.symmetric(vertical: 10),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    width: 29,
                    child: i == s.index && !s.ended
                        ? const Icon(
                            Icons.graphic_eq_rounded,
                            color: Color(0xff167157),
                            size: 20,
                          )
                        : Text(
                            (i + 1).toString().padLeft(2, '0'),
                            style: const TextStyle(
                              color: faded,
                              fontSize: 12,
                              height: 1.7,
                            ),
                          ),
                  ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          s.cuts[i].title,
                          style: TextStyle(
                            color: ink,
                            fontWeight: i == s.index
                                ? FontWeight.w700
                                : FontWeight.w500,
                            fontSize: 15,
                          ),
                        ),
                        Text(
                          s.cuts[i].subtitle.isEmpty
                              ? labelPart(s.cuts[i].part)
                              : s.cuts[i].subtitle,
                          style: const TextStyle(fontSize: 12, color: faded),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 6),
                  _Tag(labelPart(s.cuts[i].part)),
                ],
              ),
            ),
          ),
        if (s.ended)
          Align(
            alignment: Alignment.centerLeft,
            child: PaperButton(
              label: '重播本期',
              icon: Icons.replay,
              onPressed: onReplay,
            ),
          ),
      ],
    );
  }
}

String labelPart(RadioPart part) => switch (part) {
  RadioPart.host => '主持',
  RadioPart.song => '音乐',
  RadioPart.outro => '收尾',
};

class RadioTransport extends StatelessWidget {
  const RadioTransport({
    super.key,
    required this.state,
    required this.controller,
    required this.act,
  });
  final RadioSnapshot state;
  final RadioUiController controller;
  final ActionRunner act;
  @override
  Widget build(BuildContext context) {
    final s = state, current = s.current;
    final duration = s.duration.inMilliseconds;
    final position = s.position.inMilliseconds;
    final skip = current?.part == RadioPart.host;
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.ended
                          ? '播出完毕'
                          : current == null
                          ? '正在准备'
                          : labelPart(current.part),
                      style: const TextStyle(
                        color: faded,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Text(
                      current?.title ?? '即将开播',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: ink,
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -.5,
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: '上一段',
                onPressed: s.busy || s.studio
                    ? null
                    : () => act(controller.previous),
                icon: const Icon(Icons.skip_previous_rounded),
              ),
              IconButton.filled(
                tooltip: s.ended
                    ? '重播'
                    : s.playing
                    ? '暂停'
                    : '播放',
                style: IconButton.styleFrom(
                  backgroundColor: ink,
                  foregroundColor: paper,
                ),
                onPressed: s.busy || s.studio
                    ? null
                    : () => act(controller.toggle),
                icon: s.busy
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Icon(
                        s.playing
                            ? Icons.pause_rounded
                            : Icons.play_arrow_rounded,
                      ),
              ),
              IconButton(
                tooltip: '下一段',
                onPressed: s.busy || s.studio
                    ? null
                    : () => act(controller.next),
                icon: const Icon(Icons.skip_next_rounded),
              ),
            ],
          ),
          if (current != null && !s.ended)
            Row(
              children: [
                Text(
                  clockText(s.position),
                  style: const TextStyle(fontSize: 10, color: faded),
                ),
                Expanded(
                  child: SliderTheme(
                    data: SliderTheme.of(context).copyWith(
                      trackHeight: 2,
                      thumbShape: const RoundSliderThumbShape(
                        enabledThumbRadius: 5,
                      ),
                      overlayShape: const RoundSliderOverlayShape(
                        overlayRadius: 14,
                      ),
                    ),
                    child: _Seek(
                      position: position,
                      duration: duration,
                      enabled: duration > 0 && !s.busy && !s.studio,
                      onSeek: (pos) => act(() => controller.seek(pos)),
                    ),
                  ),
                ),
                Text(
                  clockText(s.duration),
                  style: const TextStyle(fontSize: 10, color: faded),
                ),
                if (skip)
                  TextButton(
                    onPressed: s.busy || s.studio
                        ? null
                        : () => act(controller.skipHost),
                    style: TextButton.styleFrom(
                      foregroundColor: faded,
                      textStyle: Theme.of(
                        context,
                      ).textTheme.labelLarge?.copyWith(fontSize: 11),
                      padding: const EdgeInsets.symmetric(horizontal: 5),
                    ),
                    child: const Text('跳过串词'),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}

class _Seek extends StatefulWidget {
  const _Seek({
    required this.position,
    required this.duration,
    required this.enabled,
    required this.onSeek,
  });
  final int position, duration;
  final bool enabled;
  final ValueChanged<Duration> onSeek;
  @override
  State<_Seek> createState() => _SeekState();
}

class _SeekState extends State<_Seek> {
  double? seek;
  @override
  Widget build(BuildContext context) {
    final max = widget.duration > 0 ? widget.duration.toDouble() : 1.0;
    return Slider(
      value: (seek ?? widget.position.toDouble()).clamp(0.0, max),
      max: max,
      semanticFormatterCallback: (v) =>
          clockText(Duration(milliseconds: v.round())),
      activeColor: ink,
      inactiveColor: line,
      onChanged: widget.enabled ? (v) => setState(() => seek = v) : null,
      onChangeEnd: (v) {
        setState(() => seek = null);
        widget.onSeek(Duration(milliseconds: v.round()));
      },
    );
  }
}
