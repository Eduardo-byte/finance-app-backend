# RSA JWT Security: Master Guide (Human & AI)

This document serves as the single source of truth for implementing and maintaining RSA-based JWT authentication between our microservices.

---

## 👨‍💼 Section 1: Human Explanation (The Big Picture)

### What is this?

Instead of using simple passwords (API Keys) that can be easily stolen, we use **Digital Signatures** (RSA JWT).

### How it works (The Bouncer Analogy):

1.  **The Stamp (Private Key):** Each backend project has its own secret "Digital Stamp." They never show this to anyone.
2.  **The Invitation (Access Token):** When a backend wants to call the Microservice, it uses its stamp to create a unique, one-time invitation. This invitation is only valid for **5 minutes**.
3.  **The Bouncer (Microservice):** Our Microservice stands at the door. It holds a "Verification Tool" (the Public Key) that can prove if an invitation was made with a real stamp.
4.  **Opening the Door:** If the bouncer verifies the stamp is real and the invitation hasn't expired, the door is opened.

### Why this is better:

- **Highly Secure:** Even if the Microservice is hacked, the hacker only finds the "Verification Tool." They cannot use it to forge invitations to attack our other systems.
- **Scalable:** We can add 100 new apps just by giving each one its own stamp and telling the bouncer about them.

---

## 🤖 Section 2: AI Implementation Roadmap

This section is for developers or AI agents to implement the logic in a new project.

### Phase 1: Key Generation

Generate a 4096-bit RSA key pair using OpenSSL.

```bash
# 1. Generate the private key
openssl genrsa -out private.pem 4096

# 2. Extract the public key from the private key
openssl rsa -in private.pem -pubout -out public.pem
```

### Phase 2: Server-Side Setup (Verification)

**Objective:** Create a Guard/Middleware that validates the signature of incoming tokens.

1.  **Dependencies:** `npm install jsonwebtoken @types/jsonwebtoken`
2.  **Environment:** Store the public key in `.env` as `PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\n..."`.
3.  **Logic:**
    - Automatically load all keys containing `PUBLIC_KEY` from `process.env`.
    - Loop through keys and use `jwt.verify(token, key, { algorithms: ['RS256'] })`.
    - If any key matches, grant access.
    - Reference implementation: `src/common/guards/jwt-rsa.guard.ts`.

### Phase 3: Client-Side Setup (Signing)

**Objective:** Teach the backend client how to sign requests.

1.  **Environment:** Store the private key in `.env` as `PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n..."`.
2.  **Logic:**
    ```javascript
    const token = jwt.sign({ iss: 'my-app-name' }, privateKey, {
      algorithm: 'RS256',
      expiresIn: '5m',
    });
    ```
3.  **Transport:** Send the token in the `Authorization: Bearer <token>` header.
4.  **Reference implementation:** `crs-backend/services/routingIntegrationService.js`.

---

## 📂 Section 3: Recommended Folder Structure

```text
/microservice-root
├── DOCS/                   <-- Guides and PRDs
├── client-example/         <-- Example scripts for other teams
├── src/
│   ├── common/
│   │   └── guards/         <-- Put JwtRsaGuard.ts here
│   └── modules/            <-- Business modules
├── .env                    <-- PUBLIC_KEY, SUPABASE_SERVICE_ROLE_KEY
└── .gitignore              <-- Ensure *.pem and .env are listed
```

---

## 🚀 Section 4: Testing & Verification

Verify your implementation by calling the microservice from a client (like `crs-backend`):

1.  **Check Microservice Logs:** Ensure it says "Loaded X public keys for RSA verification."
2.  **Run Integration Test:**
    ```bash
    curl -X POST http://localhost:3010/api/v1/routing-integration/test
    ```

---

## ✅ Final Security Checklist

- [ ] Keys generated and `*.pem` added to `.gitignore`.
- [ ] `PRIVATE_KEY` stored in Client `.env`.
- [ ] `PUBLIC_KEY` (or multiple) stored in Microservice `.env`.
- [ ] Guard registered on all sensitive routes.
- [ ] Expiration set to 5 minutes.
