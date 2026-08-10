Option Explicit
' Launch the PubMed Workbench local server DETACHED and HIDDEN, so it
' keeps running after the launcher (start.cmd) window is closed.
' All output is redirected to server.log next to this script.

Dim ws, fso, baseDir, wbNode, nodeExe, logPath, cmd, comspec

Set ws = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

baseDir = fso.GetParentFolderName(WScript.ScriptFullName)

' Prefer WorkBuddy-managed Node, otherwise fall back to node in PATH.
wbNode = ws.ExpandEnvironmentStrings("%USERPROFILE%") & _
         "\.workbuddy\binaries\node\versions\22.22.2\node.exe"
If fso.FileExists(wbNode) Then
  nodeExe = wbNode
Else
  nodeExe = "node"
End If

logPath = fso.BuildPath(baseDir, "server.log")

' Build the command. cd first so relative "serve.js" resolves regardless of
' the caller's working directory. Quotes protect paths that contain spaces.
cmd = "cd /d """ & baseDir & """ && """ & nodeExe & _
      """ serve.js > """ & logPath & """ 2>&1"

comspec = ws.ExpandEnvironmentStrings("%COMSPEC%")
' Window style 0 = hidden; False = do not wait (return immediately).
ws.Run comspec & " /c " & cmd, 0, False
