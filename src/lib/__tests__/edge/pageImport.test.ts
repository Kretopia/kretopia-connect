import { describe, expect, it } from "vitest";
import {
  assessPage, groundModelProfile, isGrounded, normalizeUserUrl, outcomeFor, outcomeForStatus, failureCodeFor,
} from "../../../../supabase/functions/_shared/pageImport";
import { normalizeImportUrl } from "../../importUrl";

// Shapes taken from real fetches of public pages (15 Dec 2026): a LinkedIn sign-in wall that still publishes the profile's
// title in its meta tags, Instagram's redirect to its login page, a site that renders in JavaScript only, a Person in JSON-LD.
const LINKEDIN_WALL = `<html><head><title>Jane Doe - Sound designer at Studio X | LinkedIn</title>
<meta property="og:title" content="Jane Doe - Sound designer at Studio X | LinkedIn">
<meta property="og:description" content="Sound designer at Studio X · Ubud, Bali · 500+ connections">
<meta property="og:image" content="https://media.example/photo.jpg"></head>
<body><header>LinkedIn Top Content People Learning Jobs Sign in Join now</header><main><h1>Sign in to view Jane’s full profile</h1>
<form>Email or phone Password Show Forgot password? Sign in</form></main></body></html>`;
const INSTAGRAM_LOGIN = `<html><head><title>Login • Instagram</title><meta property="og:title" content="Login &#x2022; Instagram">
<meta name="description" content="Welcome back to Instagram. Sign in to check out what your friends, family &amp; interests have been capturing."></head><body><div id="react-root"></div></body></html>`;
const SPA_SHELL = `<html><head><title>Loading</title><script src="/app.js"></script></head><body><div id="root"></div><noscript>Enable JavaScript</noscript></body></html>`;
const PERSON_SITE = `<html><head><title>Jane Doe — Sound designer</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Person","name":"Jane Doe","jobTitle":"Sound designer",
"description":"Jane designs sound for film and theatre.","image":"https://janedoe.example/me.jpg","address":{"addressLocality":"Ubud","addressCountry":"ID"},
"knowsAbout":["Foley","Mixing"],"sameAs":["https://vimeo.com/janedoe"]}</script></head>
<body><nav>Home Work About Contact</nav><main><h1>Jane Doe</h1><p>${"Selected work. ".repeat(30)}</p><ul><li>Night Market (2023) — sound designer</li></ul></main><footer>© 2026</footer></body></html>`;

describe("normalizeUserUrl", () => {
  it("adds https to a bare domain and keeps the path", () => {
    expect(normalizeUserUrl("janedoe.com")).toBe("https://janedoe.com/");
    expect(normalizeUserUrl("  www.janedoe.studio/work ")).toBe("https://www.janedoe.studio/work");
    expect(normalizeUserUrl("http://janedoe.com")).toBe("http://janedoe.com/");
  });
  it("rejects what is not a web address", () => {
    for (const bad of ["", "hello world", "javascript:alert(1)", "mailto:a@b.co", "ftp://x.com", "localhost", "jane", 42, null]) {
      expect(normalizeUserUrl(bad as unknown)).toBeNull();
    }
  });
  it("the client copy agrees with the server copy", () => {
    for (const v of ["janedoe.com", "https://a.co/x?y=1", "javascript:alert(1)", "not a url", "//janedoe.com", "janedoe.com:8080/x", "http://localhost"]) {
      expect(normalizeImportUrl(v)).toBe(normalizeUserUrl(v));
    }
  });
});

describe("assessPage", () => {
  it("reads a Person from JSON-LD with high confidence and keeps the navigation out of the text", () => {
    const a = assessPage(PERSON_SITE, "https://janedoe.example/", "https://janedoe.example/");
    expect(a.wall).toBe(false);
    expect(a.fields.full_name).toMatchObject({ value: "Jane Doe", strategy: "json-ld", confidence: "high" });
    expect(a.fields.role?.value).toBe("Sound designer");
    expect(a.fields.location?.value).toBe("Ubud, ID");
    expect(a.fields.skills?.value).toEqual(["Foley", "Mixing"]);
    expect(a.page.text).toContain("Night Market");
    expect(a.page.text).not.toContain("Home Work About");
    expect(a.textUsable).toBe(true);
  });

  it("treats a sign-in wall as a wall and takes only the name and headline the site itself publishes", () => {
    const a = assessPage(LINKEDIN_WALL, "https://www.linkedin.com/in/janedoe", "https://www.linkedin.com/in/janedoe");
    expect(a.wall).toBe(true);
    expect(a.textUsable).toBe(false); // the model is never called on it
    expect(a.fields.full_name).toMatchObject({ value: "Jane Doe", strategy: "meta", confidence: "medium" });
    expect(a.fields.role?.value).toBe("Sound designer at Studio X");
    expect(a.fields.bio).toBeUndefined();
    expect(a.fields.avatar_url).toBeUndefined();
    expect(outcomeFor(a.fields, [], a.wall)).toBe("partial");
  });

  it("does not pick one role out of a list of every position held", () => {
    const html = `<html><head><title>Jane Doe | LinkedIn</title><meta property="og:title" content="Jane Doe - Sound designer | LinkedIn">
<script type="application/ld+json">{"@type":"Person","name":"Jane Doe","jobTitle":["Founder","Co-chair","Intern"]}</script></head><body><main>Sign in to view Jane’s full profile Password</main></body></html>`;
    const a = assessPage(html, "https://www.linkedin.com/in/jane", "https://www.linkedin.com/in/jane");
    expect(a.fields.role).toMatchObject({ value: "Sound designer", strategy: "meta" });
  });

  it("returns nothing at all when the site sent the visitor to its login page", () => {
    const a = assessPage(INSTAGRAM_LOGIN, "https://www.instagram.com/accounts/login/?next=%2Fjane%2F", "https://www.instagram.com/jane/");
    expect(a.wall).toBe(true);
    expect(a.fields).toEqual({});
    expect(outcomeFor(a.fields, [])).toBe("empty");
  });

  it("returns nothing for a script-only shell", () => {
    const a = assessPage(SPA_SHELL, "https://janedoe.example/", "https://janedoe.example/");
    expect(a.fields).toEqual({});
    expect(a.textUsable).toBe(false);
  });

  it("does not take a generic site title as a person's name", () => {
    const a = assessPage(`<html><head><meta property="og:title" content="Access Denied"></head><body>x</body></html>`, "https://x.example/", "https://x.example/");
    expect(a.fields.full_name).toBeUndefined();
  });

  it("is not fooled by a profile that merely mentions signing in", () => {
    const html = `<html><head><title>Jane Doe</title></head><body><main><p>${"I design sound and music for theatre and film. ".repeat(12)} Clients can sign in to the portal to review mixes.</p></main></body></html>`;
    expect(assessPage(html, "https://janedoe.example/", "https://janedoe.example/").wall).toBe(false);
  });
});

describe("grounding: nothing the page does not say", () => {
  const page = "Jane Doe is a sound designer in Ubud. Selected work: Night Market (2023), Salt Road. She mixes for theatre.";
  it("matches exact and near-exact phrases only", () => {
    expect(isGrounded("Night Market", page)).toBe(true);
    expect(isGrounded("sound designer", page)).toBe(true);
    expect(isGrounded("Academy Award winner", page)).toBe(false);
    expect(isGrounded("Berlin", page)).toBe(false);
    expect(isGrounded(undefined, page)).toBe(false);
  });
  it("drops invented credits, roles, locations and years", () => {
    const { fields, credits } = groundModelProfile({
      full_name: "Jane Doe", role: "Sound designer", location: "Berlin", bio: "Jane Doe is a sound designer in Ubud.",
      skills: ["theatre", "Quantum physics"],
      credits: [
        { project_name: "Night Market", role: "sound designer", project_type: "film", year: 2023 },
        { project_name: "Blade Runner 2049", role: "composer", project_type: "film", year: 2017 },
        { project_name: "Salt Road", role: "director", project_type: "nonsense", year: 1850 },
      ],
    }, page);
    expect(fields.full_name?.value).toBe("Jane Doe");
    expect(fields.location).toBeUndefined();
    expect(fields.skills?.value).toEqual(["theatre"]);
    expect(credits.map((c) => c.project_name)).toEqual(["Night Market", "Salt Road"]);
    expect(credits[0]).toMatchObject({ role: "sound designer", year: 2023, project_type: "film" });
    expect(credits[1]).toMatchObject({ role: "", year: null, project_type: "other" }); // "director" is not on the page
  });
  it("survives garbage from the model", () => {
    for (const bad of [null, "text", 5, [], { credits: "x", skills: 3 }]) expect(() => groundModelProfile(bad, page)).not.toThrow();
  });
});

describe("outcomes", () => {
  it("maps HTTP statuses before any parsing", () => {
    expect(outcomeForStatus(403)).toBe("blocked");
    expect(outcomeForStatus(999)).toBe("blocked");
    expect(outcomeForStatus(404)).toBe("not_found");
    expect(outcomeForStatus(200)).toBeNull();
  });
  it("every failure outcome has a code the client words", () => {
    expect(failureCodeFor("login_wall")).toBe("login_wall");
    expect(failureCodeFor("blocked")).toBe("unsupported");
    expect(failureCodeFor("empty")).toBe("unreachable");
    expect(failureCodeFor("ok")).toBeNull();
  });
});

describe("withDeadline", () => {
  it("lets a fast call through and rejects a slow one without affecting the other", async () => {
    const { withDeadline } = await import("../../importUrl");
    await expect(withDeadline(Promise.resolve(1), 50)).resolves.toBe(1);
    await expect(withDeadline(new Promise(() => {}), 10, "link import")).rejects.toThrow(/timed out/);
  });
});
