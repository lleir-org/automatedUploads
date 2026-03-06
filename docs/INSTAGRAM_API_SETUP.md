# Instagram API — Fix "Insufficient developer role"

When you add your Instagram account in the Meta for Developers app (under "Generate access token" / "Add account"), Meta may show:

**"Rol de desarrollador insuficiente" / "Insufficient developer role"**

This is a **permissions/role** issue in the Meta ecosystem, not a code bug. Apply the steps below in order.

---

## 1. App role: be Administrator

Your **role in the Meta app** must allow adding accounts and generating tokens.

- Open [Meta for Developers](https://developers.facebook.com/) → your app.
- Go to **App roles** (or **Roles** in the left menu).
- Your user must have role **Administrator** (not only "Developer" or "Tester").
- If you created the app, you are usually already Admin. If someone else created it, ask them to add you as **Administrator**.

**Developer** can change code/settings but often cannot add Instagram accounts or generate tokens; **Administrator** can.

---

## 2. Use a Meta Business (optional but recommended)

For Instagram Content Publishing API, Meta expects:

- An **Instagram professional account** (Creator or Business).
- The Instagram account linked to a **Facebook Page** you manage.
- Ideally the app (and Page) under a **Meta Business** (Business Manager).

If you only have a personal Instagram or no linked Page, the "Add account" flow can fail or show role errors.

**Steps:**

1. [Meta Business Suite](https://business.facebook.com/) → **Settings** → **Accounts** → **Instagram accounts**.
2. Add your Instagram account (log in with Instagram when asked).
3. Ensure the Instagram account is linked to a **Facebook Page** (same Business Suite → **Accounts** → **Pages**).
4. In [developers.facebook.com](https://developers.facebook.com/) → your app → **Settings** → **Basic**, link the app to the same **Business** if possible.

Then try again: **Instagram** product → **API setup with Instagram business login** → **Add account**.

---

## 3. Instagram Evaluator workaround (if it still fails)

Some users report that assigning the **Instagram Evaluator** role to the Instagram account (or to your user in the app) removes the error:

- In the app, go to **Roles** or **People**.
- Add the role **Instagram Evaluator** for your user or for the Instagram account you want to use.
- Accept any email/in-app invitation from Meta.
- Try **Add account** again under "Generate access token".

This does not fix the issue for everyone; Meta’s behavior is not fully documented.

---

## 4. Scopes and App Review (for publishing)

- Use the **new** Instagram scopes (old ones are deprecated):  
  `instagram_business_basic`, `instagram_business_content_publish`, etc.
- **App Review** for Instagram is required only if your app serves **multiple businesses** (e.g. you are a tech provider). If the app is only for **your own** business/account, you can often use **Standard Access** and test with your own account without full App Review.

---

## 5. If the API path is blocked

If after these steps you still cannot add your account or generate a token:

- You can keep using **Playwright** to upload from the already-opened browser (your current `scripts/instagram.js` approach).
- Automate the same steps a human would do: open Instagram, go to create post, select file, add caption, publish.

---

## Summary checklist

| Step | Action |
|------|--------|
| 1 | In the Meta app, your role = **Administrator** (not only Developer). |
| 2 | Instagram = **professional account** (Creator/Business). |
| 3 | Instagram linked to a **Facebook Page** you manage. |
| 4 | App (and Page) in **Meta Business** if possible. |
| 5 | Try **Instagram Evaluator** role if the error persists. |
| 6 | Use new scopes: `instagram_business_*`. |

For official references: [App roles](https://developers.facebook.com/docs/development/build-and-test/app-roles/), [Instagram Content Publishing](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/content-publishing/), [App Review – Instagram](https://developers.facebook.com/docs/instagram-platform/app-review/).
