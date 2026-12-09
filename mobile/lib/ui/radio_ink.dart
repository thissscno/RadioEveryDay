import 'dart:math' as math;
import 'package:flutter/material.dart';

const ink = Color(0xff101114);
const paper = Color(0xffffffff);
const panel = Color(0xfff5f5f4);
const line = Color(0xffe8e8e6);
const faded = Color(0xff646565);
const mint = Color(0xff8ae2c2);

class DottedSky extends CustomPainter {
  const DottedSky();
  @override
  void paint(Canvas canvas, Size size) {
    final dots = Paint()..color = const Color(0xff303235);
    for (double y = 8; y < size.height; y += 18) {
      for (double x = 8; x < size.width; x += 18) {
        canvas.drawCircle(Offset(x, y), .8, dots);
      }
    }
  }

  @override
  bool shouldRepaint(DottedSky oldDelegate) => false;
}

/// Draw only this canvas on each tick, never rebuild a song list for the wave.
class AirWave extends StatefulWidget {
  const AirWave({super.key, required this.active});
  final bool active;
  @override
  State<AirWave> createState() => _AirWaveState();
}

class _AirWaveState extends State<AirWave> with SingleTickerProviderStateMixin {
  late final AnimationController clock = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2800),
  );
  void sync() {
    final animate =
        widget.active &&
        TickerMode.of(context) &&
        !(MediaQuery.maybeOf(context)?.disableAnimations ?? false);
    if (animate && !clock.isAnimating) clock.repeat();
    if (!animate && clock.isAnimating) clock.stop();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    sync();
  }

  @override
  void didUpdateWidget(AirWave old) {
    super.didUpdateWidget(old);
    sync();
  }

  @override
  void dispose() {
    clock.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => RepaintBoundary(
    child: CustomPaint(
      painter: _WavePainter(clock, widget.active),
      child: const SizedBox.expand(),
    ),
  );
}

class _WavePainter extends CustomPainter {
  _WavePainter(this.clock, this.active) : super(repaint: clock);
  final Animation<double> clock;
  final bool active;
  @override
  void paint(Canvas canvas, Size size) {
    final color = Paint()
      ..color = active ? const Color(0xffebebea) : const Color(0xffa4a5a5)
      ..strokeCap = StrokeCap.round;
    final count = (size.width / 11).floor().clamp(18, 60);
    final gap = size.width / count;
    color.strokeWidth = math.min(5, gap * .49);
    final phase = clock.value * 2 * math.pi;
    for (int i = 0; i < count; i++) {
      final x = (i + .5) / count;
      final env = .16 + .66 * math.pow(math.sin(x * math.pi), .85);
      final h =
          size.height *
          env *
          (.18 +
              .28 * (.5 + .5 * math.sin(i * .53 - phase)) +
              .35 * (.5 + .5 * math.sin(i * 1.69 + phase * 2)) +
              .19 * (.5 + .5 * math.cos(i * .27 - phase * 3)));
      final left = (i + .5) * gap;
      canvas.drawLine(
        Offset(left, size.height),
        Offset(left, size.height - h),
        color,
      );
    }
  }

  @override
  bool shouldRepaint(_WavePainter oldDelegate) =>
      oldDelegate.active != active || oldDelegate.clock != clock;
}

class AirMark extends StatelessWidget {
  const AirMark({super.key});
  @override
  Widget build(BuildContext context) => Container(
    width: 38,
    height: 38,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      color: mint.withAlpha(32),
      border: Border.all(color: mint.withAlpha(76)),
    ),
    alignment: Alignment.center,
    child: Container(
      width: 23,
      height: 23,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: mint.withAlpha(26),
        border: Border.all(color: mint.withAlpha(75)),
      ),
      alignment: Alignment.center,
      child: Container(
        width: 7,
        height: 7,
        decoration: const BoxDecoration(color: mint, shape: BoxShape.circle),
      ),
    ),
  );
}

class PaperButton extends StatelessWidget {
  const PaperButton({
    super.key,
    required this.label,
    required this.icon,
    required this.onPressed,
    this.solid = false,
  });
  final String label;
  final IconData icon;
  final VoidCallback? onPressed;
  final bool solid;
  @override
  Widget build(BuildContext context) => TextButton.icon(
    onPressed: onPressed,
    icon: Icon(icon, size: 17),
    label: Text(label, overflow: TextOverflow.ellipsis),
    style: TextButton.styleFrom(
      minimumSize: const Size(44, 44),
      padding: const EdgeInsets.symmetric(horizontal: 14),
      foregroundColor: solid ? paper : ink,
      backgroundColor: solid ? ink : panel,
      textStyle: Theme.of(context).textTheme.labelLarge?.copyWith(
        fontSize: 13,
        fontWeight: FontWeight.w600,
      ),
    ),
  );
}
