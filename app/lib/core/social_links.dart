import 'package:url_launcher/url_launcher.dart';

enum SocialPlatform { github, telegram, instagram, email }

class SocialLink {
  const SocialLink({
    required this.platform,
    required this.name,
    required this.handle,
    required this.url,
  });

  final SocialPlatform platform;
  final String name;
  final String handle;
  final String url;

  bool get handleIsLabel => handle == name;
}

typedef SocialLinkOpener = Future<bool> Function(String url);

abstract final class SocialLinks {
  /// Official M.2.H VPN & DNS channels. Kept in-app and static so no remote
  /// registry can alter where the app sends users.
  static const List<SocialLink> all = <SocialLink>[
    SocialLink(
      platform: SocialPlatform.github,
      name: 'GitHub',
      handle: '@prince-m2hgamerz',
      url: 'https://github.com/prince-m2hgamerz',
    ),
    SocialLink(
      platform: SocialPlatform.telegram,
      name: 'Telegram',
      handle: '@m2hgamerz',
      url: 'https://t.me/m2hgamerz',
    ),
    SocialLink(
      platform: SocialPlatform.instagram,
      name: 'Instagram',
      handle: '@m2hgamerz',
      url: 'https://instagram.com/m2hgamerz',
    ),
    SocialLink(
      platform: SocialPlatform.email,
      name: 'Email',
      handle: 'help@m2hwebsolution.in',
      url: 'mailto:help@m2hwebsolution.in',
    ),
  ];
}

bool isAllowedSocialUrl(String url) {
  final uri = Uri.tryParse(url);
  if (uri == null) {
    return false;
  }
  if (uri.scheme == 'https') {
    return uri.hasAuthority && uri.host.isNotEmpty;
  }
  if (uri.scheme == 'mailto') {
    final address = uri.path;
    return address.contains('@') && !address.contains(' ');
  }
  return false;
}

Future<bool> openSocialUrl(String url) async {
  if (!isAllowedSocialUrl(url)) {
    return false;
  }
  final uri = Uri.parse(url);
  try {
    if (await launchUrl(uri, mode: LaunchMode.externalApplication)) {
      return true;
    }
  } catch (_) {}
  try {
    return await launchUrl(uri, mode: LaunchMode.platformDefault);
  } catch (_) {
    return false;
  }
}
