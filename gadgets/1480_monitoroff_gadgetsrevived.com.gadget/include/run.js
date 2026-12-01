// JavaScript Document


function runMonOff(){
System.Shell.execute(System.Gadget.path + "\\core\\nircmd.exe" , 'monitor off');
 }

function loadGadget(){

	System.Gadget.onDock = dockStateChanged;
	System.Gadget.onUndock = dockStateChanged;


	System.Gadget.settingsUI = "settings.html";
	 System.Gadget.onSettingsClosed = settingsClosed;
}

function dockStateChanged(){
//change size depending on state
if (!System.Gadget.docked){ 
 
  with (document.body.style)
 {
  width = "135px";
  height = "98px";

 }
 background.style.width = "135px";
 background.style.height = "98px";
 background.src = "url(../images/dell.png)";
 }
 
 else if(System.Gadget.docked){
  with (document.body.style)
 {
  width = "80px";
  height = "58px";
 }
 background.style.width = "80px";
 background.style.height = "58px";
 background.src = "url(../images/dell2.png)";
 }

}