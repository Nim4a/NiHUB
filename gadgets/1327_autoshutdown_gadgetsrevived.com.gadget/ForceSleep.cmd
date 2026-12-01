@ECHO OFF
%windir%\System32\powercfg.exe /h off
@ECHO. Hibernation Disabled
@ECHO.
@ECHO. Avekening...
@ECHO.
@ECHO.  -=   DO NOT CLOSE!!!  =-
@ECHO. Hibernation is Enabling... 
%windir%\System32\rundll32.exe powrprof.dll,SetSuspendState
%windir%\System32\powercfg.exe /h on
@ECHO.
@ECHO. Hibernation Enabled.
@ECHO. END.