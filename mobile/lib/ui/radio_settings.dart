import 'package:flutter/material.dart';
import 'radio_panels.dart';
import 'radio_ui.dart';

Future<void> showServiceSettings(
  BuildContext context,
  RadioUiController c,
  ActionRunner act,
) async {
  final values = await showDialog<(String, String)>(
    context: context,
    builder: (ctx) => _Settings(url: c.state.serviceUrl),
  );
  if (values != null) await act(() => c.configureService(values.$1, values.$2));
}

class _Settings extends StatefulWidget {
  const _Settings({required this.url});
  final String url;
  @override
  State<_Settings> createState() => _SettingsState();
}

class _SettingsState extends State<_Settings> {
  late final url = TextEditingController(text: widget.url);
  final token = TextEditingController();
  String? error;
  @override
  void dispose() {
    url.dispose();
    token.dispose();
    super.dispose();
  }

  void save() {
    final raw = url.text.trim(), uri = Uri.tryParse(raw);
    if (raw.isNotEmpty &&
        (uri == null ||
            uri.scheme != 'https' ||
            uri.host.isEmpty ||
            uri.userInfo.isNotEmpty ||
            uri.hasQuery ||
            uri.hasFragment)) {
      setState(() => error = '请输入不含用户名、密码或参数的 HTTPS 地址。');
      return;
    }
    Navigator.of(context).pop((raw, token.text.trim()));
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    scrollable: true,
    title: const Text('电台服务'),
    content: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text('默认不联网。开启在线节目后，节目请求和你输入的内容会发送到你填写的服务器。请只连接自己信任的服务。'),
        const SizedBox(height: 14),
        TextField(
          controller: url,
          autocorrect: false,
          enableSuggestions: false,
          keyboardType: TextInputType.url,
          decoration: InputDecoration(
            labelText: 'HTTPS 服务地址',
            hintText: '留空使用本地节目',
            errorText: error,
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: token,
          autocorrect: false,
          enableSuggestions: false,
          obscureText: true,
          decoration: const InputDecoration(labelText: '访问令牌（仅本次）'),
        ),
        const SizedBox(height: 10),
        const Text(
          '不要填写音乐、Fish Audio 或模型供应商的密钥。供应商密钥只配置在服务端。',
          style: TextStyle(fontSize: 12),
        ),
      ],
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('取消'),
      ),
      FilledButton(onPressed: save, child: const Text('应用')),
    ],
  );
}
