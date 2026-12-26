use sha2::{Digest, Sha256};

pub const SOCIALS_SEAL_HEX: &str =
    "9585e2037fc850c6fe790009fd70cb0a080162ff5372e222555e507cd7c52694";

const VERSION_PUBLIC_KEY_HEX: &str =
    "f7116b5e2e8594ad00a4980437f12b1d484ffab48ce09295d82b69bdb724712d";

const SOCIALS: [(&str, &str, &str, &str); 4] = [
    (
        "github",
        "GitHub",
        "@prince-m2hgamerz",
        "https://github.com/prince-m2hgamerz",
    ),
    (
        "telegram",
        "Telegram",
        "@m2hgamerz",
        "https://t.me/m2hgamerz",
    ),
    (
        "instagram",
        "Instagram",
        "@m2hgamerz",
        "https://instagram.com/m2hgamerz",
    ),
    (
        "email",
        "Email",
        "help@m2hwebsolution.in",
        "mailto:help@m2hwebsolution.in",
    ),
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RegistrySocial {
    pub platform: String,
    pub name: String,
    pub handle: String,
    pub url: String,
}

pub const OFFICIAL_ORIGIN: &str = "https://m2hvpn.m2hwebsolution.in";

/// Primary self-hosted signed update feed (`version.json` + sibling
/// `version.sig`). No third-party mirror is configured.
pub fn manifest_url() -> String {
    format!("{OFFICIAL_ORIGIN}/version.json")
}

/// Self-hosted release page URL used when an update is available.
pub fn release_page_url() -> String {
    format!("{OFFICIAL_ORIGIN}/releases")
}

pub fn version_public_key_hex() -> String {
    VERSION_PUBLIC_KEY_HEX.to_string()
}

pub fn socials() -> Vec<RegistrySocial> {
    SOCIALS
        .iter()
        .map(|(platform, name, handle, url)| RegistrySocial {
            platform: (*platform).to_string(),
            name: (*name).to_string(),
            handle: (*handle).to_string(),
            url: (*url).to_string(),
        })
        .collect()
}

pub fn canonical_social_text() -> String {
    socials()
        .iter()
        .map(|entry| {
            format!(
                "{}|{}|{}|{}",
                entry.platform, entry.name, entry.handle, entry.url
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

pub fn socials_digest() -> String {
    hex::encode(Sha256::digest(canonical_social_text().as_bytes()))
}

/// Signed version feed endpoints, all on the official self-hosted origin.
pub fn version_mirrors() -> Vec<String> {
    vec![
        manifest_url(),
        format!("{OFFICIAL_ORIGIN}/m2h/version.json"),
        format!("{OFFICIAL_ORIGIN}/data/version.json"),
        format!("{OFFICIAL_ORIGIN}/updates/version.json"),
    ]
}

include!(concat!(env!("OUT_DIR"), "/build_flags.rs"));

pub fn compiled_socials_seal() -> &'static str {
    SOCIALS_SEAL_HEX
}

pub fn dev_origin_allowed() -> bool {
    DEV_ORIGIN_ALLOWED
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remote_endpoints_use_the_self_hosted_origin() {
        assert_eq!(
            manifest_url(),
            "https://m2hvpn.m2hwebsolution.in/version.json"
        );
        assert_eq!(
            release_page_url(),
            "https://m2hvpn.m2hwebsolution.in/releases"
        );
        assert_eq!(version_public_key_hex().len(), 64);
        let mirrors = version_mirrors();
        assert_eq!(mirrors.len(), 4);
        assert_eq!(mirrors[0], manifest_url());
        assert!(mirrors
            .iter()
            .all(|url| url.starts_with("https://m2hvpn.m2hwebsolution.in/")));
        assert_eq!(directory_url_count(), 4);
    }

    fn directory_url_count() -> usize {
        crate::directory_registry::directory_mirrors()
            .iter()
            .filter(|url| !url.is_empty())
            .count()
    }

    #[test]
    fn registry_holds_only_the_four_official_m2h_socials() {
        let list = socials();
        assert_eq!(list.len(), 4);
        assert_eq!(list[0].platform, "github");
        assert_eq!(list[0].handle, "@prince-m2hgamerz");
        assert_eq!(list[0].url, "https://github.com/prince-m2hgamerz");
        assert_eq!(list[1].platform, "telegram");
        assert_eq!(list[1].url, "https://t.me/m2hgamerz");
        assert_eq!(list[2].platform, "instagram");
        assert_eq!(list[2].url, "https://instagram.com/m2hgamerz");
        assert_eq!(list[3].platform, "email");
        assert_eq!(list[3].url, "mailto:help@m2hwebsolution.in");
        assert!(list[..3]
            .iter()
            .all(|entry| entry.url.starts_with("https://")));
        assert!(list[3].url.starts_with("mailto:"));
    }

    #[test]
    fn compiled_seal_matches_runtime_registry() {
        assert_eq!(socials_digest(), SOCIALS_SEAL_HEX);
    }
}
