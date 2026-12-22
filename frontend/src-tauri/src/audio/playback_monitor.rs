// Audio playback device monitoring for Bluetooth detection
use serde::Serialize;
use anyhow::Result;

#[cfg(target_os = "macos")]
use log::debug;

#[derive(Debug, Clone, Serialize)]
pub struct AudioOutputInfo {
    pub device_name: String,
    pub is_bluetooth: bool,
    pub sample_rate: Option<u32>,
    pub device_type: String,
}

/// Convert an optional device into the same error the platform getters used
/// to return inline. Kept separate so the no-device path is unit-testable
/// without opening real audio hardware.
fn require_output_device<T>(device: Option<T>) -> Result<T> {
    device.ok_or_else(|| anyhow::anyhow!("No default output device found"))
}

/// Get information about the current audio output device
pub async fn get_active_audio_output() -> Result<AudioOutputInfo> {
    #[cfg(target_os = "macos")]
    {
        get_macos_output().await
    }

    #[cfg(target_os = "windows")]
    {
        get_windows_output().await
    }

    #[cfg(target_os = "linux")]
    {
        get_linux_output().await
    }
}

#[cfg(target_os = "macos")]
fn classify_macos_output(device_name: &str) -> (bool, &'static str) {
    // Heuristic: Check if device name contains bluetooth-related keywords
    let name_lower = device_name.to_lowercase();
    let is_bluetooth = name_lower.contains("airpods")
        || name_lower.contains("bluetooth")
        || name_lower.contains("wireless")
        || name_lower.contains("wh-")  // Sony WH-* series
        || name_lower.contains("beats")
        || name_lower.contains("bose")
        || name_lower.contains("jabra")
        || name_lower.contains("jbl")
        || name_lower.contains("anker");

    let device_type = if name_lower.contains("speaker") || name_lower.contains("display") {
        "Speaker"
    } else if name_lower.contains("headphone") || name_lower.contains("airpod") || name_lower.contains("earbud") {
        "Headphones"
    } else {
        "Unknown"
    };

    (is_bluetooth, device_type)
}

#[cfg(target_os = "macos")]
async fn get_macos_output() -> Result<AudioOutputInfo> {
    use cpal::traits::{DeviceTrait, HostTrait};

    // Get default output device using cpal
    let host = cpal::default_host();
    let device = require_output_device(host.default_output_device())?;

    let device_name = device.name().unwrap_or_else(|_| "Unknown".to_string());

    // Get sample rate
    let sample_rate = device.default_output_config()
        .ok()
        .map(|config| config.sample_rate().0);

    let (is_bluetooth, device_type) = classify_macos_output(&device_name);

    debug!("Active output device: {} (Bluetooth: {}, Type: {}, Rate: {:?} Hz)",
           device_name, is_bluetooth, device_type, sample_rate);

    Ok(AudioOutputInfo {
        device_name,
        is_bluetooth,
        sample_rate,
        device_type: device_type.to_string(),
    })
}

#[cfg(target_os = "windows")]
fn classify_windows_output(device_name: &str) -> (bool, &'static str) {
    // Windows Bluetooth detection
    let name_lower = device_name.to_lowercase();
    let is_bluetooth = name_lower.contains("bluetooth")
        || name_lower.contains("wireless")
        || name_lower.contains("bt ")
        || name_lower.contains("airpods")
        || name_lower.contains("wh-")
        || name_lower.contains("headset");

    let device_type = if name_lower.contains("speaker") {
        "Speaker"
    } else if name_lower.contains("headphone") || name_lower.contains("headset") {
        "Headphones"
    } else {
        "Unknown"
    };

    (is_bluetooth, device_type)
}

#[cfg(target_os = "windows")]
async fn get_windows_output() -> Result<AudioOutputInfo> {
    use cpal::traits::{DeviceTrait, HostTrait};

    let host = cpal::default_host();
    let device = require_output_device(host.default_output_device())?;

    let device_name = device.name().unwrap_or_else(|_| "Unknown".to_string());

    let sample_rate = device.default_output_config()
        .ok()
        .map(|config| config.sample_rate().0);

    let (is_bluetooth, device_type) = classify_windows_output(&device_name);

    Ok(AudioOutputInfo {
        device_name,
        is_bluetooth,
        sample_rate,
        device_type: device_type.to_string(),
    })
}

#[cfg(target_os = "linux")]
fn classify_linux_output(device_name: &str) -> (bool, &'static str) {
    // Linux Bluetooth detection (PulseAudio/PipeWire naming)
    let name_lower = device_name.to_lowercase();
    let is_bluetooth = name_lower.contains("bluez")
        || name_lower.contains("bluetooth")
        || name_lower.contains("wireless")
        || name_lower.contains("a2dp")
        || name_lower.contains("airpods")
        || name_lower.contains("wh-");

    let device_type = if name_lower.contains("speaker") {
        "Speaker"
    } else if name_lower.contains("headphone") || name_lower.contains("headset") {
        "Headphones"
    } else {
        "Unknown"
    };

    (is_bluetooth, device_type)
}

#[cfg(target_os = "linux")]
async fn get_linux_output() -> Result<AudioOutputInfo> {
    use cpal::traits::{DeviceTrait, HostTrait};

    // Serialize every alsa-lib call: see ALSA_GLOBAL_LOCK doc comment in
    // devices/platform/linux.rs. The rest of the function (string heuristics)
    // does not touch alsa-lib and can run unlocked.
    let (device_name, sample_rate) = {
        let _guard = crate::audio::devices::platform::linux::ALSA_GLOBAL_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());

        let host = cpal::default_host();
        let device = require_output_device(host.default_output_device())?;

        let name = device.name().unwrap_or_else(|_| "Unknown".to_string());
        let rate = device.default_output_config()
            .ok()
            .map(|config| config.sample_rate().0);
        (name, rate)
    };

    let (is_bluetooth, device_type) = classify_linux_output(&device_name);

    Ok(AudioOutputInfo {
        device_name,
        is_bluetooth,
        sample_rate,
        device_type: device_type.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_output_device_is_reported() {
        let error = require_output_device::<()>(None).unwrap_err();
        assert_eq!(error.to_string(), "No default output device found");
        assert_eq!(require_output_device(Some(7)).unwrap(), 7);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn classifies_macos_output_names() {
        assert_eq!(classify_macos_output("AirPods Pro"), (true, "Headphones"));
        assert_eq!(classify_macos_output("MacBook Pro Speakers"), (false, "Speaker"));
        assert_eq!(classify_macos_output("WH-1000XM5"), (true, "Unknown"));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn classifies_windows_output_names() {
        assert_eq!(classify_windows_output("Speakers (Realtek)"), (false, "Speaker"));
        assert_eq!(classify_windows_output("Bluetooth Headset"), (true, "Headphones"));
        assert_eq!(classify_windows_output("AirPods Pro"), (true, "Unknown"));
        assert_eq!(classify_windows_output("WH-1000XM5"), (true, "Unknown"));
        assert_eq!(classify_windows_output("Wireless Headphones"), (true, "Headphones"));
        assert_eq!(classify_windows_output("HDMI Output"), (false, "Unknown"));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn classifies_linux_output_names() {
        assert_eq!(classify_linux_output("bluez_output.00_11_22"), (true, "Unknown"));
        assert_eq!(classify_linux_output("Built-in Audio Analog Stereo"), (false, "Unknown"));
        assert_eq!(classify_linux_output("A2DP Headphones"), (true, "Headphones"));
    }

    /// Opens real audio hardware, so it is excluded from ordinary CI runs.
    /// Run on a machine with an audio output device:
    /// `cargo test --release --locked -p meetily --lib --target x86_64-pc-windows-msvc -- --ignored get_output_device_with_hardware`
    #[tokio::test]
    #[ignore = "requires a physical audio output device; cpal/WASAPI can abort (0xc0000005) on hosts without one"]
    async fn get_output_device_with_hardware() {
        let result = get_active_audio_output().await;
        assert!(result.is_ok(), "Should be able to get output device");

        if let Ok(info) = result {
            assert!(!info.device_name.is_empty(), "device name should not be empty");
            assert!(
                ["Speaker", "Headphones", "Unknown"].contains(&info.device_type.as_str()),
                "unexpected device type: {}",
                info.device_type
            );
            println!("Output device: {}", info.device_name);
            println!("Is Bluetooth: {}", info.is_bluetooth);
            println!("Sample rate: {:?}", info.sample_rate);
            println!("Type: {}", info.device_type);
        }
    }
}
