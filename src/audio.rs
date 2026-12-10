// Master output volume + mute through the Windows Core Audio API.
//
// Why in-process instead of an external helper: every gadget call already goes
// through this host's synchronous loopback RPC, so reading/writing the endpoint
// volume costs microseconds here versus spawning a process on each slider move
// (the legacy AudioSwitch helper does exactly that and visibly lags).

use windows::core::Interface;
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_APARTMENTTHREADED, COINIT_MULTITHREADED,
    STGM,
};
use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;

thread_local! {
    static COM_READY: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// RPC handlers run on the server's worker threads, so COM has to be brought up
/// per thread; MTA keeps the endpoint pointer usable from whichever thread asks.
fn com_up() {
    COM_READY.with(|c| {
        if !c.get() {
            unsafe {
                let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
                if hr.is_err() {
                    let hr2 = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
                    if hr2.is_err() {
                        crate::rpc::rlog(&format!("audio: CoInitializeEx mta={hr:?} sta={hr2:?}"));
                    }
                }
            }
            c.set(true);
        }
    });
}

fn endpoint() -> Result<IAudioEndpointVolume, String> {
    com_up();
    unsafe {
        let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
            .map_err(|e| format!("CoCreateInstance={e}"))?;
        let dev = en
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .map_err(|e| format!("GetDefaultAudioEndpoint={e}"))?;
        let vol: IAudioEndpointVolume = dev
            .Activate(CLSCTX_ALL, None)
            .map_err(|e| format!("Activate={e}"))?;
        Ok(vol)
    }
}

/// (percent 0..100, muted)
pub fn get() -> Result<(u32, bool), String> {
    let ep = endpoint()?;
    unsafe {
        let lvl = ep.GetMasterVolumeLevelScalar().map_err(|e| format!("GetLevel={e}"))?;
        let mute = ep.GetMute().map_err(|e| format!("GetMute={e}"))?.as_bool();
        Ok(((lvl * 100.0).round().clamp(0.0, 100.0) as u32, mute))
    }
}

pub fn set(pct: u32) -> Result<(), String> {
    let ep = endpoint()?;
    let v = (pct.min(100) as f32) / 100.0;
    unsafe {
        ep.SetMasterVolumeLevelScalar(v, std::ptr::null())
            .map_err(|e| format!("SetLevel={e}"))
    }
}

pub fn set_mute(m: bool) -> Result<(), String> {
    let ep = endpoint()?;
    unsafe { ep.SetMute(m, std::ptr::null()).map_err(|e| format!("SetMute={e}")) }
}

pub fn get_mute() -> Result<bool, String> {
    let ep = endpoint()?;
    unsafe {
        ep.GetMute()
            .map_err(|e| format!("GetMute={e}"))
            .map(|b| b.as_bool())
    }
}

/// Operator diagnostic: which step of the chain fails, with the raw HRESULT.
pub fn probe() -> String {
    match get() {
        Ok((v, m)) => format!("ok level={v} mute={m}"),
        Err(e) => format!("fail {e}"),
    }
}

/* ── نامِ دیوایسِ پیش‌فرضِ پخش ─────────────────────────────────────────────
   از winmm می‌پرسیم (نه از COM): waveOutGetDevCapsW با WAVE_MAPPER نامِ
   خواناِ همان دیوایسی را می‌دهد که ویندوز پخش می‌کند — بدونِ PropertyStore و
   بدونِ فیچرِ تازه. نمونه: «Speakers (Realtek(R) Audio)». */
#[repr(C)]
struct WaveOutCapsW {
    w_mid: u16,
    w_pid: u16,
    v_driver_version: u32,
    sz_pname: [u16; 32],
    dw_formats: u32,
    w_channels: u16,
    w_reserved1: u16,
    dw_support: u32,
}

#[link(name = "winmm")]
unsafe extern "system" {
    fn waveOutGetDevCapsW(u_device_id: usize, pwc: *mut WaveOutCapsW, cbwoc: u32) -> u32;
}

/// نامِ خوانایِ همان دیوایسی که ویندوز پخش می‌کند (PropertyStore)، و اگر نشد
/// نامِ mapper از winmm. اندازه‌گیری: mapper نامِ بی‌معنیِ «Microsoft Sound Mapper»
/// می‌دهد، پس مسیرِ درست PropertyStore است.
pub fn endpoint_name() -> Result<String, String> {
    com_up();
    unsafe {
        let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
            .map_err(|e| format!("CoCreateInstance={e}"))?;
        let dev = en
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .map_err(|e| format!("GetDefaultAudioEndpoint={e}"))?;
        let store = dev
            .OpenPropertyStore(STGM(0))
            .map_err(|e| format!("OpenPropertyStore={e}"))?;
        let pv = store
            .GetValue(&PKEY_Device_FriendlyName)
            .map_err(|e| format!("GetValue={e}"))?;
        let pw = PropVariantToStringAlloc(&pv).map_err(|e| format!("PropVariantToString={e}"))?;
        Ok(pw.to_string().unwrap_or_default())
    }
}

pub fn device_name() -> Option<String> {
    if let Ok(n) = endpoint_name() {
        let n = n.trim().to_string();
        if !n.is_empty() {
            return Some(n);
        }
    }
    mapper_name()
}

fn mapper_name() -> Option<String> {
    const WAVE_MAPPER: usize = 0xFFFF_FFFF;
    unsafe {
        let mut c: WaveOutCapsW = std::mem::zeroed();
        let rc = waveOutGetDevCapsW(
            WAVE_MAPPER,
            &mut c,
            std::mem::size_of::<WaveOutCapsW>() as u32,
        );
        if rc != 0 {
            return None;
        }
        let n = c.sz_pname.iter().position(|&x| x == 0).unwrap_or(32);
        if n == 0 {
            return None;
        }
        Some(String::from_utf16_lossy(&c.sz_pname[..n]))
    }
}
