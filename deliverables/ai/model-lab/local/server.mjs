import http from "node:http";
import {DatabaseSync} from "node:sqlite";
import {createHash, timingSafeEqual} from "node:crypto";
import {mkdirSync, readFileSync, readdirSync} from "node:fs";
import {dirname, join, resolve, extname} from "node:path";
import {fileURLToPath} from "node:url";
import {handleLab} from "../shared/lab-handler.mjs";

const key = process.env.LOCAL_WORKER_KEY;
if (!key || !/^[A-Za-z0-9_-]{40,100}$/.test(key)) throw Error("로컬 워커 연결 키가 필요합니다.");
const hash = value => createHash("sha256").update(value).digest();
process.env.LAB_OPEN = "true";
process.env.LAB_ACCESS = JSON.stringify({[hash(key).toString("hex")]:{role:"worker",realm:"team"}});
delete process.env.LAB_SHARED_ACCESS;

const file = resolve(process.env.LOCAL_LAB_DB || "data/local-lab.sqlite");
mkdirSync(dirname(file), {recursive:true});
const db = new DatabaseSync(file);
db.exec("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS objects (name TEXT PRIMARY KEY, payload TEXT NOT NULL)");
const lookup = db.prepare("SELECT payload FROM objects WHERE name=?");
const put = db.prepare("INSERT INTO objects VALUES (?,?) ON CONFLICT(name) DO UPDATE SET payload=excluded.payload");
function read(name) {
  const row = lookup.get(name);
  return row ? {value:JSON.parse(row.payload)} : null;
}
function write(name, value) { put.run(name, JSON.stringify(value)); }
const listeners = new Set();
function changeJobs(root, edit) {
  const name = root + "/jobs.json";
  db.exec("BEGIN IMMEDIATE");
  try {
    const jobs = read(name)?.value || [];
    const result = edit(jobs);
    if (result.write) write(name, jobs);
    db.exec("COMMIT");
    if (result.write && jobs.some(j => j.state === "queued")) for (const wake of listeners) wake();
    return result.value;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
db.prepare("DELETE FROM objects WHERE name=?").run("lab-v1/team/worker.json");
const storage = {read, write, changeJobs, target:()=>null, backend:"local"};
const publicDir = fileURLToPath(new URL("../public/", import.meta.url));
const assets = new Set(readdirSync(publicDir, {withFileTypes:true}).filter(f=>f.isFile()).map(f=>f.name));
const types = {".html":"text/html", ".css":"text/css", ".js":"text/javascript", ".mjs":"text/javascript"};

const server = http.createServer(async (req, res) => {
  res.status = code => {res.statusCode=code; return res;};
  res.json = value => {res.setHeader("Content-Type","application/json; charset=utf-8"); res.end(JSON.stringify(value));};
  res.setHeader("Cache-Control","no-store");
  res.setHeader("X-Content-Type-Options","nosniff");
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/worker/ready") {
      return res.status(timingSafeEqual(hash(req.headers.authorization || ""),hash("Bearer "+key)) ? 200 : 403).json({});
    }
    if (url.pathname === "/worker/wait") {
      if (!timingSafeEqual(hash(req.headers.authorization || ""),hash("Bearer "+key))) return res.status(403).json({});
      const wake = () => { clearTimeout(timer); listeners.delete(wake); if (!res.destroyed) res.json({}); };
      const timer = setTimeout(wake,18000);
      res.once("close",()=>{clearTimeout(timer); listeners.delete(wake);});
      if ((read("lab-v1/team/jobs.json")?.value || []).some(j=>j.state==="queued")) return wake();
      listeners.add(wake);
      return;
    }
    if (url.pathname === "/api/lab") {
      req.query = Object.fromEntries(url.searchParams);
      if (req.method === "POST") {
        if (!req.headers["content-type"]?.startsWith("application/json")) return res.status(415).json({});
        let size=0;
        const chunks=[];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 5*1024*1024) return res.status(413).json({error:"사진 크기를 줄여 주세요."});
          chunks.push(chunk);
        }
        try { req.body = JSON.parse(Buffer.concat(chunks).toString()); }
        catch { return res.status(400).json({error:"요청 형식을 확인하세요."}); }
        if (!req.body || typeof req.body !== "object") return res.status(400).json({});
      }
      return await handleLab(req,res,storage);
    }
    const name = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (req.method !== "GET" || !assets.has(name)) return res.status(404).json({});
    res.setHeader("Content-Type",(types[extname(name)] || "application/octet-stream")+"; charset=utf-8");
    res.end(readFileSync(join(publicDir,name)));
  } catch (err) {
    console.error("로컬 요청 실패",err.message);
    if (!res.headersSent) res.status(500).json({error:"4060 시험 서버 로그를 확인하세요."});
    else res.end();
  }
});
server.listen(Number(process.env.LOCAL_LAB_PORT || 18766),"127.0.0.1",()=>console.log("4060 로컬 시험 API 준비 완료"));
