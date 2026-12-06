import { api, session } from "../api.js";
import { h, guarded } from "../dom.js";

export function authView(root, ctx) {
  let mode = "login";
  const error = h("div", { class: "error" });

  const username = h("input", { name: "username", autocomplete: "username", required: true, placeholder: "username or email" });
  const email = h("input", { name: "email", type: "email", autocomplete: "email", placeholder: "you@example.com" });
  const password = h("input", { name: "password", type: "password", autocomplete: "current-password", required: true, minlength: 8, maxlength: 72 });
  const emailField = h("label", { class: "field", hidden: true }, "Email", email);
  const submit = h("button", { type: "submit" }, "Sign in");
  const loginTab = h("button", { type: "button", class: "active", onclick: () => setMode("login") }, "Sign in");
  const registerTab = h("button", { type: "button", onclick: () => setMode("register") }, "Register");

  function setMode(next) {
    mode = next;
    error.textContent = "";
    loginTab.classList.toggle("active", mode === "login");
    registerTab.classList.toggle("active", mode === "register");
    emailField.hidden = mode === "login";
    email.required = mode === "register";
    username.placeholder = mode === "login" ? "username or email" : "username";
    password.autocomplete = mode === "login" ? "current-password" : "new-password";
    submit.textContent = mode === "login" ? "Sign in" : "Create account";
  }

  async function signIn() {
    const token = await api("/auth/login", { method: "POST", form: { username: username.value, password: password.value } });
    session.set(token.access_token);
    await ctx.start();
    location.hash = "#/explorer";
  }

  const form = h(
    "form",
    {
      onsubmit: async (event) => {
        event.preventDefault();
        error.textContent = "";
        await guarded(submit, async () => {
          try {
            if (mode === "register") {
              await api("/auth/register", { method: "POST", body: { email: email.value, username: username.value, password: password.value } });
            }
            await signIn();
          } catch (err) {
            error.textContent = err.message;
          }
        });
      },
    },
    emailField,
    h("label", { class: "field" }, "Username", username),
    h("label", { class: "field" }, "Password", password),
    error,
    submit,
  );

  root.replaceChildren(
    h(
      "div",
      { class: "auth-wrap" },
      h("h1", {}, "Chain", h("span", {}, "Sleuth")),
      h("p", { class: "muted", style: "text-align:center" }, "Blockchain investigations and paper trading"),
      h("div", { class: "card" }, h("div", { class: "tabs" }, loginTab, registerTab), form),
    ),
  );
}
