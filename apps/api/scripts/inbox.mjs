import { SMTPServer } from "smtp-server";
import { simpleParser } from "mailparser";
import { createServer } from "node:http";

if (process.env.NODE_ENV === "production")
  throw Error("Only for local testing");
const messages = [];
const smtp = new SMTPServer({
  disabledCommands: ["AUTH", "STARTTLS"],
  authOptional: true,
  size: 65536,
  onData(stream, session, done) {
    simpleParser(stream).then(({ subject, text }) => {
      if (stream.sizeExceeded) return done(Error("Too large"));
      messages.unshift(
        [session.envelope.rcptTo[0].address, subject, text].join("\n"),
      );
      messages.splice(20);
      done();
    }, done);
  },
});
smtp.listen(1025, "127.0.0.1");
const escapeHtml = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
createServer((req, res) => {
  if (
    req.headers.host !== "127.0.0.1:8025" ||
    req.method !== "GET" ||
    req.url !== "/"
  ) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy":
      "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  });
  const body = messages
    .map(
      (m) =>
        "<article>" +
        escapeHtml(m).replace(
          /^http:\/\/(?:localhost|127\.0\.0\.1):\d+\/(?:verify-email|reset-password)#token=[\w-]+$/gm,
          (url) => '<a href="' + url + '">Mở liên kết</a>',
        ) +
        "</article>",
    )
    .join("");
  res.end(
    '<!doctype html><html lang="vi"><title>Hộp thư thử nghiệm</title><style>body{font:16px/1.6 system-ui;max-width:680px;margin:5% auto;background:#f6f6ef;color:#163b36}article{white-space:pre-wrap;padding:24px;background:white;margin:20px 0;border-radius:16px}a{color:#075e48}</style><h1>Hộp thư thử nghiệm</h1><a href="/">Tải thư mới</a>' +
      (body || "<p>Chưa có thư.</p>") +
      "</html>",
  );
}).listen(8025, "127.0.0.1", () =>
  console.log("Hộp thư cục bộ http://127.0.0.1:8025 · SMTP 127.0.0.1:1025"),
);
