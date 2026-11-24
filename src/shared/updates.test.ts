import { describe, expect, it } from "vitest";
import { checkToken, describeUpdateError, isPlaceholderRepo, PLACEHOLDER_OWNER, readPublishRepo, readPublishRepoFromUpdateYml, redactSecrets } from "./updates";

describe("readPublishRepo", () => {
  it("lee el destino GitHub de build.publish (lista u objeto)", () => {
    expect(readPublishRepo({ build: { publish: [{ provider: "github", owner: "ozod", repo: "SnipageX3" }] } })).toEqual({ owner: "ozod", repo: "SnipageX3" });
    expect(readPublishRepo({ build: { publish: { provider: "github", owner: " ozod ", repo: "SnipageX3" } } })).toEqual({ owner: "ozod", repo: "SnipageX3" });
  });
  it("ignora otros proveedores y configuraciones incompletas", () => {
    expect(readPublishRepo({ build: { publish: [{ provider: "generic", url: "https://x" }] } })).toBeNull();
    expect(readPublishRepo({ build: { publish: [{ provider: "github", owner: "", repo: "x" }] } })).toBeNull();
    expect(readPublishRepo({ build: {} })).toBeNull();
    expect(readPublishRepo(null)).toBeNull();
  });
});

describe("readPublishRepoFromUpdateYml", () => {
  it("lee el repositorio del fichero app-update.yml generado por electron-builder", () => {
    expect(readPublishRepoFromUpdateYml("owner: ozod175\r\nrepo: SnipageX3\r\nprovider: github\r\nprivate: true\r\nreleaseType: release\r\n")).toEqual({ owner: "ozod175", repo: "SnipageX3" });
    expect(readPublishRepoFromUpdateYml("owner: mi-usuario\nrepo: \"mi repo\"\nprovider: github")).toEqual({ owner: "mi-usuario", repo: "mi repo" });
  });
  it("ignora ficheros sin repositorio github o con campos incompletos", () => {
    expect(readPublishRepoFromUpdateYml("")).toBeNull();
    expect(readPublishRepoFromUpdateYml("owner: x\nrepo: y\nprovider: generic")).toBeNull();
    expect(readPublishRepoFromUpdateYml("owner: \nrepo: SnipageX3\nprovider: github")).toBeNull();
  });
});

describe("isPlaceholderRepo", () => {
  it("detecta el valor de ejemplo y nombres inválidos", () => {
    expect(isPlaceholderRepo(null)).toBe(true);
    expect(isPlaceholderRepo({ owner: PLACEHOLDER_OWNER, repo: "SnipageX3" })).toBe(true);
    expect(isPlaceholderRepo({ owner: "mi usuario", repo: "SnipageX3" })).toBe(true);
    expect(isPlaceholderRepo({ owner: "ozod-kh", repo: "SnipageX3" })).toBe(false);
  });
});

describe("checkToken", () => {
  // El token de prueba NO se copia en el código: el valor real vive en el fichero .env (GITHUB_TOKEN) y se
  // lee de la variable de entorno; si no está definido (p. ej. CI) se usa un ficticio con el mismo formato.
  const fine = process.env.GITHUB_TOKEN || `github_pat_${"a".repeat(30)}`;
  it("acepta tokens de GitHub y quita prefijos y espacios", () => {
    expect(checkToken(`  ${fine}\r\n`)).toEqual({ ok: true, token: fine });
    expect(checkToken(`Bearer ${fine}`)).toEqual({ ok: true, token: fine });
    expect(checkToken(`token ${fine}`)).toEqual({ ok: true, token: fine });
  });
  it("cadena vacía = quitar el token", () => {
    expect(checkToken("   ")).toEqual({ ok: true, token: "" });
  });
  it("rechaza lo que no parece un token", () => {
    expect(checkToken("ghp_abc def ghi jklmnopqrstuvwxyz").ok).toBe(false);
    expect(checkToken("corto").ok).toBe(false);
    expect(checkToken("ghp_con;caracteres*raros_0123456789").ok).toBe(false);
  });
});

describe("redactSecrets", () => {
  it("oculta tokens y cabeceras Authorization", () => {
    expect(redactSecrets("fallo con ghp_abcdefghijklmnopqrstuvwxyz0123456789 y más")).not.toContain("ghp_abcdef");
    expect(redactSecrets("otro github_pat_abcdefghijklmnopqrstuvwxyz0123456789 secreto")).toBe("otro *** secreto");
    expect(redactSecrets('{"authorization":"token abc123secret"}')).not.toContain("abc123secret");
  });
});

describe("describeUpdateError", () => {
  const err = (message: string, code?: string) => Object.assign(new Error(message), code ? { code } : {});
  it("traduce los casos habituales", () => {
    expect(describeUpdateError(err("401 \"Unauthorized\""))).toMatch(/token/i);
    expect(describeUpdateError(err("Unable to find latest version on GitHub (https://api.github.com/x), 404", "ERR_UPDATER_LATEST_VERSION_NOT_FOUND"))).toMatch(/release/i);
    expect(describeUpdateError(err("Cannot find latest.yml", "ERR_UPDATER_CHANNEL_FILE_NOT_FOUND"))).toMatch(/latest\.yml/);
    expect(describeUpdateError(err("getaddrinfo ENOTFOUND api.github.com"))).toMatch(/contactar/i);
    expect(describeUpdateError(err("sha512 checksum mismatch, expected a, got b"))).toMatch(/dañada/);
  });
  it("nunca deja pasar un token en el mensaje", () => {
    const message = describeUpdateError(err("algo raro con ghp_abcdefghijklmnopqrstuvwxyz0123456789"));
    expect(message).not.toContain("ghp_abcdefghij");
  });
});
