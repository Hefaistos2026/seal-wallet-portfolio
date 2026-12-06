// Approval window for a site's request (connect / sign message / sign transaction): shows the site, the exact request and
// the raw bytes, and asks for the password when the wallet is locked. Nothing is signed until the user approves here.
import "./shim";
import { getCompiledTransactionMessageDecoder, getTransactionDecoder, getBase64Decoder } from "@solana/kit";
const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const fromHex = (h: string) => Uint8Array.from((h.match(/../g) || []).map(x => parseInt(x, 16)));
const PROGRAMS: Record<string, string> = { "11111111111111111111111111111111": "System Program", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr": "Memo Program", "ring1GaLCuJnkUMVkX2JeZLTTX17wKsV4fZmPVzXANW": "Helius Privacy Rings", "ComputeBudget111111111111111111111111111111": "Compute Budget", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA": "SPL Token", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb": "Token-2022", "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL": "Associated Token Account" };
const id = new URLSearchParams(location.search).get("id")!;
const bg = async (m: any) => { const r = await chrome.runtime.sendMessage(m); if (r?.error) throw new Error(r.error); return r };

const req = await bg({ t: "pending", id });
const site = esc(req.origin), locked = !req.unlocked;
let body = "";
if (req.method === "connect") body = `<p>wants to <b>connect</b> to your wallet. It will see your public address (<span class="mono">${esc(req.address || "")}</span>) and can ask you to sign. It can never sign without your approval here.</p>`;
else if (req.method === "signMessage") {
  const bytes = fromHex(req.params.message); let text = ""; try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes) } catch {}
  body = `<p>asks you to <b>sign a message</b> (free, moves no funds).</p>${text ? `<p class="k">message</p><pre>${esc(text)}</pre>` : `<p class="warn">binary message (not text): only sign if you trust this site.</p>`}<details><summary>raw (hex)</summary><textarea readonly rows="3">${esc(req.params.message)}</textarea></details>`;
  if (/sign to unlock your private wallet/.test(text) && req.origin !== "https://seal.army") body += `<p class="warn">⚠ This message unlocks your seal.army private wallet, but the site is not seal.army. Reject it.</p>`;
} else {
  const raw = fromHex(req.params.tx), tx: any = getTransactionDecoder().decode(raw), m: any = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
  const accts: string[] = m.staticAccounts || [], progs = [...new Set((m.instructionHeaders ? m.instructionHeaders.map((h: any) => accts[h.programAccountIndex]) : (m.instructions || []).map((i: any) => accts[i.programAddressIndex])) as string[])];
  const b64 = getBase64Decoder().decode(tx.messageBytes);
  body = `<p>asks you to <b>${req.method === "signAndSendTransaction" ? "sign and send" : "sign"} a transaction</b>.</p>
    <table><tr><td>fee payer</td><td class="mono">${esc(accts[0] || "")}${accts[0] === req.address ? " (you)" : ""}</td></tr><tr><td>network</td><td class="mono">${esc(req.params.chain || "solana:mainnet")}</td></tr></table>
    <p class="k">programs called</p><ul>${progs.map(p => `<li><b>${esc(PROGRAMS[p] || "unknown program")}</b><br><span class="mono">${esc(p)}</span></li>`).join("")}</ul>
    ${progs.some(p => !PROGRAMS[p]) ? `<p class="warn">This transaction calls a program the wallet doesn't know. Only approve if you trust ${site}.</p>` : ""}
    <details><summary>audit the raw transaction</summary><p class="k">accounts (${accts.length})</p><ol class="mono acc">${accts.map(a => `<li>${esc(a)}</li>`).join("")}</ol>
      <p class="k">message (base64)</p><textarea readonly rows="4">${esc(b64)}</textarea>
      <p class="tiny"><a href="https://explorer.solana.com/tx/inspector?message=${encodeURIComponent(b64)}" target="_blank" rel="noopener">open in Solana Explorer inspector ↗ (simulates the balance changes)</a></p></details>`;
}
$("app").innerHTML = `<div class="card review"><h2>${site}</h2>${req.origin.startsWith("https://seal.army") ? "" : `<p class="tiny">not seal.army: check this is the site you meant.</p>`}${body}
  ${locked ? `<label>wallet password<input id="pw" type="password" autofocus></label>` : ""}<p id="err" class="err"></p>
  <button class="btn" id="yes">${req.method === "connect" ? "connect" : "approve"}</button><button class="btn ghost" id="no">reject</button></div>`;
$("no").onclick = async () => { await bg({ t: "decide", id, ok: false }).catch(() => {}); window.close() };
$("yes").onclick = async () => { try { await bg({ t: "decide", id, ok: true, password: locked ? ($("pw") as HTMLInputElement).value : undefined }); window.close() } catch (e: any) { $("err").textContent = e.message } };
