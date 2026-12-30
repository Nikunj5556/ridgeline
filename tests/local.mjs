import http from "node:http";
import fs from "node:fs";
import config from "../api/config.js";
import profile from "../api/profile.js";
http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1").pathname;
      res.status = (n) => {
        res.statusCode = n;
        return res;
      };
      res.json = (data) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(data));
      };
      if (url === "/api/config") return config(req, res);
      if (url === "/api/profile") {
        let body = "";
        for await (let chunk of req) {
          body += chunk;
          if (body.length > 1000000) throw Error();
        }
        if (body) req.body = JSON.parse(body);
        return profile(req, res);
      }
      const name = url === "/" ? "index.html" : url.slice(1);
      if (!/^(vendor\/)?[\w.-]+\.(js|css|html|svg)$/.test(name)) throw Error();
      res.setHeader(
        "Content-Type",
        {
          js: "text/javascript",
          html: "text/html",
          svg: "image/svg+xml",
          css: "text/css",
        }[name.split(".").pop()] + "; charset=utf-8",
      );
      res.end(fs.readFileSync(new URL("../public/" + name, import.meta.url)));
    } catch {
      res.statusCode = 404;
      res.end();
    }
  })
  .listen(4173, "127.0.0.1", () => console.log("http://127.0.0.1:4173"));
