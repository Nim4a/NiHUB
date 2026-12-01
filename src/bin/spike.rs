// GadgetHub spike: prove that a legacy .gadget (HTML/JS, Windows Sidebar API) runs
// inside WebView2 hosted by Rust, with the GadgetHub compatibility shim injected.
use std::time::{Duration, Instant};
use tao::dpi::LogicalSize;
use tao::event::{Event, StartCause, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoop};
use tao::window::WindowBuilder;
use wry::WebViewBuilder;

const SHIM: &str = include_str!("../../src/shim.js");

fn main() -> wry::Result<()> {
    let url = std::env::args().nth(1).unwrap_or_else(|| {
        "C:/Users/nima/AppData/Local/Microsoft/Windows Sidebar/Gadgets/AudioSwitch.gadget/gadget.html".to_string()
    });
    let url = format!("file:///{}", url.replace('\\', "/"));
    println!("SPIKE_URL {url}");

    let event_loop = EventLoop::new();
    let window = WindowBuilder::new()
        .with_title("GadgetHub Spike")
        .with_inner_size(LogicalSize::new(300.0, 200.0))
        .build(&event_loop)
        .expect("window");

    let webview = WebViewBuilder::new()
        .with_url(url)
        .with_initialization_script(SHIM)
        .with_ipc_handler(|req| {
            println!("SPIKE_IPC {}", req.body());
        })
        .with_devtools(false)
        .build(&window)?;

    let probe = r#"(function(){var b=document.getElementById('background');
        return JSON.stringify({title:document.title, hasSystem:typeof System!=='undefined',
        hasActX:typeof ActiveXObject!=='undefined', bgImg:(document.querySelector('img.gh-gbackground')||{}).src||'',
        devName:(document.getElementById('devName')||{}).innerText||'', devSub:(document.getElementById('devSub')||{}).innerText||'',
        vol:(document.getElementById('volTxt')||{}).innerText||'', barW:((document.getElementById('volFill')||{}).style||{}).width||'',
        bodyText:(document.body.innerText||'').replace(/\s+/g,' ').slice(0,300)});})()"#;

    let deadline = Instant::now() + Duration::from_millis(3500);
    let mut fired = false;
    event_loop.run(move |event, _target, control_flow| {
        *control_flow = ControlFlow::WaitUntil(deadline);
        match event {
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => *control_flow = ControlFlow::Exit,
            Event::NewEvents(StartCause::ResumeTimeReached { .. }) if !fired => {
                fired = true;
                let _ = webview.evaluate_script_with_callback(probe, |r| {
                    println!("SPIKE_RESULT {r}");
                    std::process::exit(0);
                });
                *control_flow = ControlFlow::WaitUntil(Instant::now() + Duration::from_secs(6));
            }
            _ => {}
        }
    });
}
