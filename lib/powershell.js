export const PS_PREFIX = "try{[Console]::OutputEncoding=[System.Text.Encoding]::UTF8}catch{};";

export const psq = (value) => `'${String(value ?? "").replace(/'/g, "''")}'`;