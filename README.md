# ScanDine

> REST API for a QR-based digital menu platform. Cafe owners register, build their menu, and share it with customers via a generated QR code.

Built with **Express 5 · MongoDB · JWT · ImageKit · NodeMailer**

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [Authentication](#authentication)
- [Error Handling](#error-handling)
- [Logging](#logging)
- [Deployment](#deployment)
- [Contributing](#contributing)
- [License](#license)

---

## Features

- **User accounts** — register, email OTP verification, login, forgot/reset password
- **Cafe management** — create and update a cafe profile, upload cafe image
- **Menu builder** — full CRUD for menu items with multi-image upload, availability toggle, and chef's special flag
- **QR code generation** — generate a scannable QR code that links to the public menu
- **Public browsing** — customers view cafe menus without logging in
- **Security** — JWT (HTTP-only cookies), token blacklist on logout, bcrypt password hashing, Helmet, CORS, rate limiting

---

## Tech Stack

| Layer         | Technology                       |
| ------------- | -------------------------------- |
| Runtime       | Node.js ≥ 20                     |
| Framework     | Express 5                        |
| Database      | MongoDB (Mongoose ODM)           |
| Auth          | JWT, bcrypt                      |
| File Storage  | ImageKit                         |
| Email         | Nodemailer + Google OAuth2       |
| QR Generation | qrcode                           |
| Logging       | Winston + Morgan                 |
| Security      | Helmet, CORS, express-rate-limit |
| Validation    | express-validator                |
| Dev Tools     | Nodemon, ESLint, Prettier        |

---

## Project Structure

```
├── index.js                  # Server entry point
├── package.json
├── .github/workflows/
│   └── deploy.yml            # GitHub Actions → EC2 deploy
└── src/
    ├── app.js                # Express app setup (middleware, routes, error handler)
    ├── config/
    │   ├── config.js         # Environment variable loader
    │   └── db.js             # MongoDB connection
    ├── controllers/
    │   ├── user.controller.js
    │   ├── cafe.controller.js
    │   └── menu.controller.js
    ├── middlewares/
    │   ├── auth.js           # Authenticate logged-in user
    │   └── cafeAuth.js       # Authenticate user + verify cafe ownership
    ├── models/
    │   ├── user.model.js
    │   ├── cafe.model.js
    │   ├── menu.model.js
    │   └── blacklistToken.model.js
    ├── routes/
    │   ├── user.routes.js
    │   ├── cafe.routes.js
    │   └── menu.routes.js
    ├── services/
    │   ├── email.service.js  # Send emails via Google OAuth2
    │   └── storage.service.js# ImageKit upload/delete helpers
    ├── utils/
    │   ├── appError.js       # Custom error class
    │   ├── categoryImages.js # Default category image map
    │   ├── emailTemplates.js # HTML email templates
    │   └── multer.js         # File upload config (memory storage)
    ├── validators/
    │   ├── auth.validator.js
    │   ├── cafe.validator.js
    │   └── menu.validator.js
    └── loggers/
        ├── winston.logger.js # App logger (file + console)
        └── morgan.logger.js  # HTTP request logger
```

---

## Getting Started

### Prerequisites

- **Node.js** ≥ 20
- **MongoDB** instance (local or Atlas)
- **ImageKit** account (for image uploads)
- **Google Cloud** project with OAuth2 credentials (for sending emails)

### Install & Run

```bash
# 1. Clone the repo
git clone https://github.com/NamanShrivastava1/ScanDine.git
cd Backend

# 2. Install dependencies
npm install

# 3. Create a .env file (see section below)
cp .env.example .env

# 4. Start in development mode
npm run dev
```

The server starts at `http://localhost:3000` (or the port set in `.env`).

### Available Scripts

| Script             | Description                      |
| ------------------ | -------------------------------- |
| `npm run dev`      | Start with Nodemon (development) |
| `npm start`        | Start in production mode         |
| `npm run lint`     | Run ESLint                       |
| `npm run lint:fix` | Auto-fix lint issues             |
| `npm run format`   | Format code with Prettier        |

---

## Environment Variables

Create a `.env` file in the project root:

```env
# ── Required ─────────────────────────────────────────
NODE_ENV=development
PORT=3000
MONGO_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/<db>
ACCESS_TOKEN_SECRET=<unique-random-secret-at-least-32-bytes>
REFRESH_TOKEN_SECRET=<different-unique-random-secret-at-least-32-bytes>
CLIENT_ORIGINS=http://localhost:8080,https://scan-dine.vercel.app

# ── Email (Google OAuth2) ────────────────────────────
EMAIL_USER=your-email@gmail.com
GOOGLE_CLIENT_ID=<google-client-id>
GOOGLE_CLIENT_SECRET=<google-client-secret>
REFRESH_TOKEN=<google-oauth-refresh-token>

# ── Image Uploads ────────────────────────────────────
IMAGEKIT_PRIVATE_KEY=<imagekit-private-key>
```

> **Note:** `MONGO_URI`, `ACCESS_TOKEN_SECRET` (or legacy `JWT_SECRET`), and `REFRESH_TOKEN_SECRET` are required. Use separate, randomly generated secrets of at least 32 bytes. `CLIENT_ORIGINS` is a comma-separated allowlist used for CORS and cookie-authenticated state-changing requests.

---

## API Reference

Base URL: `/api/v1`

### Health Check

| Method | Endpoint  | Description                |
| ------ | --------- | -------------------------- |
| GET    | `/health` | Returns `{ status: "OK" }` |

---

### Users — `/api/v1/users`

| Method | Endpoint             | Auth    | Description                            |
| ------ | -------------------- | ------- | -------------------------------------- |
| POST   | `/register`          | Public  | Register a new user                    |
| POST   | `/login`             | Public  | Login and receive access/refresh cookies |
| POST   | `/refresh`           | Public  | Rotate refresh token and issue access token |
| POST   | `/verify-otp`        | Public  | Verify email OTP                       |
| POST   | `/resend-otp`        | Public  | Resend verification OTP                |
| POST   | `/forget-password`   | Public  | Request password reset OTP             |
| POST   | `/reset-password`    | Private | Reset password with OTP                |
| GET    | `/me`                | Private | Get current user                       |
| GET    | `/dashboard/profile` | Private | Get profile for dashboard              |
| POST   | `/logout`            | Private | Revoke the current session              |
| DELETE | `/delete`            | Private | Delete account + all owned cafes/menus |

---

### Cafes — `/api/v1/cafe`

| Method | Endpoint        | Auth       | Description                      |
| ------ | --------------- | ---------- | -------------------------------- |
| POST   | `/createCafe`   | Private    | Create a cafe                    |
| GET    | `/showCafe`     | Private    | Get your cafe details            |
| PUT    | `/updateCafe`   | Cafe Owner | Update cafe details + image      |
| POST   | `/upload-image` | Cafe Owner | Upload cafe logo/image           |
| GET    | `/generate-qr`  | Cafe Owner | Generate QR code for public menu |
| GET    | `/public-cafes` | Public     | List all cafes                   |

---

### Menu — `/api/v1/menu`

| Method | Endpoint                     | Auth       | Description                           |
| ------ | ---------------------------- | ---------- | ------------------------------------- |
| POST   | `/`                          | Cafe Owner | Add a menu item                       |
| GET    | `/my-menu`                   | Cafe Owner | Get all items for your cafe           |
| PUT    | `/:menuItemId`               | Cafe Owner | Update a menu item                    |
| DELETE | `/:menuItemId`               | Cafe Owner | Delete a menu item                    |
| POST   | `/upload-images/:menuItemId` | Cafe Owner | Upload images for a menu item (max 5) |
| PUT    | `/availability/:id`          | Cafe Owner | Toggle item availability              |
| GET    | `/:cafeId`                   | Public     | Get menu items by cafe                |
| GET    | `/public/:cafeId`            | Public     | Get public menu for a cafe            |

---

## Authentication

The API uses short-lived access JWTs and rotating refresh JWTs. Both are stored in HTTP-only cookies; the access token is also returned in the login/refresh response for clients that use the `Authorization: Bearer` header. Refresh tokens are stored in MongoDB only as SHA-256 hashes.

### Flow

1. **Register** → an OTP is sent to the user's email.
2. **Verify OTP** → account is activated.
3. **Login** → a signed access token (15 minutes) and refresh token (30 days) are set as `httpOnly` cookies.
4. **Authenticated requests** → use the access cookie or `Authorization: Bearer <access-token>`. The server validates the signature, token type, user version, and active session.
5. **Refresh** → send `POST /api/v1/users/refresh` with credentials enabled. The refresh cookie is rotated; the previous token is revoked and reuse revokes its session family. A trusted `Origin` is required.
6. **Logout** → `POST /api/v1/users/logout` revokes the current session and clears both cookies.

Cookies use `Secure` and `SameSite=None` in production (to support the deployed cross-origin frontend), and `SameSite=Lax` for local development. Cookie-authenticated state-changing requests require an allowed `Origin`; configure production frontend URLs in `CLIENT_ORIGINS`.

Browser clients must send requests with credentials enabled (`credentials: 'include'` or `withCredentials: true`), keep the access token in memory if using the Bearer header, and never store the refresh token in browser-accessible storage. Coordinate refresh requests so only one rotation runs at a time.

### Middleware

| Middleware         | Description                                                   |
| ------------------ | ------------------------------------------------------------- |
| `authenticateUser` | Verifies access JWT, active refresh session, and `jwtVersion` |
| `authenticateCafe` | Runs `authenticateUser` logic + verifies the user owns a cafe |

### Password Reset

1. `POST /forget-password` with email → sends a reset OTP.
2. `POST /reset-password` with user ID, OTP, and new password → updates the password, increments `jwtVersion`, and revokes all refresh sessions.

---

## Error Handling

All errors follow a consistent JSON format:

```json
{
  "status": "fail",
  "message": "Human-readable error message"
}
```

In **development**, responses also include a `stack` trace.

### Status Codes

| Code | Meaning                                      |
| ---- | -------------------------------------------- |
| 400  | Validation error, duplicate field, bad input |
| 401  | Missing/invalid/expired token                |
| 403  | Forbidden (e.g., CORS, no cafe ownership)    |
| 404  | Route or resource not found                  |
| 429  | Rate limit exceeded                          |
| 500  | Internal server error                        |

### Rate Limiting

| Scope                | Window | Max Requests |
| -------------------- | ------ | ------------ |
| All `/api/v1` routes | 15 min | 100          |
| Login endpoint       | 5 min  | 5            |

---

## Logging

- **Winston** — app-level logger with levels `error`, `warn`, `info`, `http`, `debug`.
  - Development: colorized console output.
  - Production: JSON logs written to `logs/error.log` and `logs/combined.log`.
- **Morgan** — HTTP request logging piped through Winston's `http` level.

---

## Deployment

The project includes a GitHub Actions workflow (`.github/workflows/deploy.yml`) that deploys to an **EC2 instance** on every push to `master`.

### What the workflow does

1. Checks out the latest code.
2. SSHs into the EC2 instance.
3. Pulls the latest changes, installs production dependencies, and restarts the process via **PM2**.

### Required GitHub Secrets

| Secret        | Description                    |
| ------------- | ------------------------------ |
| `EC2_HOST`    | Public IP or hostname of EC2   |
| `EC2_USER`    | SSH username (e.g., `ubuntu`)  |
| `EC2_SSH_KEY` | Private SSH key for the server |

### Process Management

The app runs under **PM2** in production with graceful shutdown support (handles `SIGTERM`).

---

## Contributing

1. Fork the repository.
2. Create a feature branch: `git checkout -b feature/your-feature`.
3. Commit your changes: `git commit -m "feat: add your feature"`.
4. Push to the branch: `git push origin feature/your-feature`.
5. Open a pull request.

Please run `npm run lint` and `npm run format` before submitting.

---

## License

This project is licensed under the [ISC License](https://opensource.org/licenses/ISC).
