const PREFIX = "try{[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding $false}catch{};$OutputEncoding=New-Object System.Text.UTF8Encoding $false;";

export const psq = (value) => `'${String(value ?? "").replace(/['\u2018\u2019\u201a\u201b]/g, "$&$&")}'`;

export const powershell = (script) => ["powershell", ["-NoProfile", "-NonInteractive", "-Command", PREFIX + script]];

export const IS_LINK_PS = "($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -and $f.LinkType";
