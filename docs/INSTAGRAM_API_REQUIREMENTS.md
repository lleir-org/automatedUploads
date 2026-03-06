# What you need to create Instagram posts via API

Checklist of everything required to publish content (images, videos, Reels) to Instagram using the Instagram Graph API.

---

## 1. Account setup

| Requirement | Details |
|-------------|---------|
| **Instagram account** | Must be a **professional account** (Creator or Business). Personal accounts cannot use the Content Publishing API. |
| **Facebook Page** | Your Instagram account must be **linked to a Facebook Page** that you manage. |
| **Page Publishing Authorization (PPA)** | The Page must have completed PPA before you can publish via API. |

**How to check:** [Meta Business Suite](https://business.facebook.com/) → Settings → Accounts → Instagram accounts → your account. It should show as connected and linked to a Page.

---

## 2. Meta app (developers.facebook.com)

| Requirement | Details |
|-------------|---------|
| **App** | A Meta/Facebook app with the **Instagram** product added. |
| **Your role** | You must be **Administrator** on the app (so you can add the Instagram account and generate tokens). |
| **App ↔ Business** | Link the app to your **Meta Business** (Settings → Basic) so it can use the Page and Instagram account. |

---

## 3. Permissions (scopes)

For **Facebook Login** (recommended for publishing):

| Scope | Purpose |
|-------|---------|
| `pages_show_list` | List Pages the user manages. |
| `pages_read_engagement` | Read Page data. |
| `instagram_basic` | Basic Instagram profile. |
| `instagram_content_publish` | **Publish** content (photos, videos, Reels) to Instagram. |

If you use **Instagram Login** instead, use the newer business scopes:  
`instagram_business_basic`, `instagram_business_content_publish`.

---

## 4. Access token

You need a **Page access token** that has the Instagram publishing permissions above.

- **User token** with those scopes, then exchange for a **Page token** for your Page.
- That Page token is used to get the **Instagram Business Account ID** (IG User ID) and to call the publishing endpoints.

Flow:

1. User logs in with Facebook (or Instagram) and grants the scopes.
2. Get Page access token for the Page linked to your Instagram.
3. Use that token with `GET /me/accounts` and then `GET /{page-id}?fields=instagram_business_account` to get the **IG User ID**.
4. Use the same token for `POST /{ig-user-id}/media` and `POST /{ig-user-id}/media_publish`.

---

## 5. Technical requirements for each post

| Requirement | Details |
|-------------|---------|
| **Image/Video URL** | Media must be hosted on a **publicly accessible URL** (HTTPS). Instagram fetches the file from this URL; it cannot upload from your local disk directly. |
| **URL format** | Use only **US ASCII** characters in the URL (no special characters). |
| **Video (Reels)** | MP4 or MOV, H.264 or HEVC, typically max 100 MB, 3 s–15 min, recommended aspect ratio 9:16, max width 1920 px. |
| **Rate limit** | About **25 API-published posts per Instagram account per 24 hours**. |

So for each publication you need: **caption** (optional), **media URL** (required), and optionally **location**, **user tags**, etc., depending on content type.

---

## 6. App Review (when needed)

- **Only your own account:** You can use **Standard Access** and test with your own Instagram/Page without App Review.
- **Multiple businesses (e.g. SaaS):** You need **Advanced Access** and **App Review** for `instagram_content_publish` (or the Instagram Login equivalent).

---

## Summary checklist

- [ ] Instagram = professional account (Creator/Business)
- [ ] Instagram linked to a Facebook Page (and PPA done)
- [ ] Meta app created, Instagram product added, you are Administrator
- [ ] App linked to your Meta Business
- [ ] Permissions: `instagram_content_publish` (+ `instagram_basic`, `pages_show_list`, `pages_read_engagement`)
- [ ] Page access token with those permissions
- [ ] IG User ID (Instagram Business Account ID) for that Page
- [ ] Media (image/video) available at a **public URL** when you call the API

Once you have the token and IG User ID, you create a media container with `POST /{ig-user-id}/media` (passing `image_url` or `video_url` and optionally `caption`), then publish it with `POST /{ig-user-id}/media_publish`.

Official docs: [Publish Content - Instagram Platform](https://developers.facebook.com/docs/instagram-api/guides/content-publishing).
