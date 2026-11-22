import { Elysia, t } from "elysia";
import { db, schema } from "@apoteku/db";
import { eq, or, and, sql } from "drizzle-orm";
import { ROLE_PERMISSIONS, resolveEffectivePermissions, type UserRole } from "@apoteku/core";
import { invalidateUserPermsCache } from "../../middleware/rbac.guard.js";

export const authRoutes = new Elysia({ prefix: "/api" })
  // 1. AUTH LOGIN
  .post(
    "/auth/login",
    async ({ body, set }) => {
      try {
        const identifier = (body.identifier || "").trim().toLowerCase();
        const pin = (body.pin || "").trim();

        if (!identifier || !pin) {
          set.status = 400;
          return { success: false, error: "Username dan PIN wajib diisi" };
        }

        // Query user with branch
        const [user] = await db
          .select({
            id: schema.users.id,
            tenantId: schema.users.tenantId,
            branchId: schema.users.branchId,
            username: schema.users.username,
            fullName: schema.users.fullName,
            email: schema.users.email,
            phone: schema.users.phone,
            role: schema.users.role,
            customPermissions: schema.users.customPermissions,
            pin: schema.users.pin,
            avatarUrl: schema.users.avatarUrl,
            isActive: schema.users.isActive,
            branchName: schema.branches.name,
            branchCode: schema.branches.code
          })
          .from(schema.users)
          .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
          .where(
            or(
              eq(sql`LOWER(${schema.users.username})`, identifier),
              eq(sql`LOWER(${schema.users.email})`, identifier)
            )
          )
          .limit(1);

        if (!user || !user.isActive) {
          set.status = 401;
          return { success: false, error: "Pengguna tidak ditemukan atau tidak aktif" };
        }

        // Check PIN (gunakan default "123456" jika kolom pin di DB masih null/kosong)
        const expectedPin = (user.pin || "123456").trim();
        if (expectedPin !== pin) {
          set.status = 401;
          return { success: false, error: "PIN yang dimasukkan salah" };
        }

        // Resolve active branch (gunakan branchId pilihan saat login jika valid, atau default user/cabang penugasan)
        const isAllAssigned = !user.branchId || user.branchId === "ALL";
        let activeBranchId = isAllAssigned ? "ALL" : user.branchId;
        let activeBranchName = isAllAssigned ? "Semua Cabang" : (user.branchName || "Apotek Hafidz Farma");
        let activeBranchCode = isAllAssigned ? "ALL" : (user.branchCode || "PUSAT");

        if (body.branchId && body.branchId !== "1" && body.branchId !== "ALL") {
          const [selectedBranch] = await db
            .select({
              id: schema.branches.id,
              name: schema.branches.name,
              code: schema.branches.code
            })
            .from(schema.branches)
            .where(eq(schema.branches.id, body.branchId))
            .limit(1);
          if (selectedBranch) {
            activeBranchId = selectedBranch.id;
            activeBranchName = selectedBranch.name;
            activeBranchCode = selectedBranch.code;
          }
        }

        // Determine permissions based on role matrix + custom user permissions
        const customUserPerms = ((user.customPermissions as string[]) || []);
        const permissions = resolveEffectivePermissions(user.role as UserRole, customUserPerms);

        return {
          success: true,
          message: `Selamat datang, ${user.fullName}`,
          data: {
            user: {
              id: user.id,
              tenantId: user.tenantId,
              branchId: activeBranchId,
              assignedBranchId: isAllAssigned ? "ALL" : user.branchId,
              branchName: activeBranchName,
              branchCode: activeBranchCode,
              username: user.username,
              fullName: user.fullName,
              email: user.email,
              phone: user.phone,
              role: user.role,
              avatarUrl: user.avatarUrl,
              customPermissions: customUserPerms,
              permissions
            },
            token: `demo-token-${user.id}-${Date.now()}`
          }
        };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        identifier: t.String(),
        pin: t.String(),
        branchId: t.Optional(t.Nullable(t.String()))
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Login Pegawai Menggunakan Username / Email dan PIN"
      }
    }
  )

  // 1b. AUTH ME (Get current user profile & live permissions from DB)
  .get(
    "/auth/me",
    async ({ headers, set }) => {
      try {
        const userId = headers["x-user-id"];
        if (!userId) {
          set.status = 401;
          return { success: false, error: "Tidak terautentikasi: header x-user-id tidak ditemukan" };
        }

        const [user] = await db
          .select({
            id: schema.users.id,
            tenantId: schema.users.tenantId,
            branchId: schema.users.branchId,
            username: schema.users.username,
            fullName: schema.users.fullName,
            email: schema.users.email,
            phone: schema.users.phone,
            role: schema.users.role,
            customPermissions: schema.users.customPermissions,
            avatarUrl: schema.users.avatarUrl,
            isActive: schema.users.isActive,
            branchName: schema.branches.name,
            branchCode: schema.branches.code
          })
          .from(schema.users)
          .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
          .where(eq(schema.users.id, userId))
          .limit(1);

        if (!user || !user.isActive) {
          set.status = 401;
          return { success: false, error: "Pengguna tidak ditemukan atau berstatus nonaktif" };
        }

        const role = user.role as UserRole;
        const customUserPerms = ((user.customPermissions as string[]) || []);
        const permissions = resolveEffectivePermissions(role, customUserPerms);
        const isAllAssigned = !user.branchId || user.branchId === "ALL";

        return {
          success: true,
          data: {
            user: {
              ...user,
              branchId: isAllAssigned ? "ALL" : user.branchId,
              assignedBranchId: isAllAssigned ? "ALL" : user.branchId,
              branchName: isAllAssigned ? "Semua Cabang" : (user.branchName || "Apotek Hafidz Farma Pusat"),
              customPermissions: customUserPerms,
              permissions
            }
          }
        };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Ambil Profil & Hak Akses Pengguna Aktif Terkini"
      }
    }
  )

  // 1c. AUTH STATUS (Check whether system is initialized with at least 1 user)
  .get(
    "/auth/status",
    async () => {
      try {
        const [{ totalUsers }] = await db
          .select({ totalUsers: sql<number>`count(*)::int` })
          .from(schema.users);

        return {
          success: true,
          data: {
            userCount: totalUsers,
            isInitialized: totalUsers > 0
          }
        };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Status Inisialisasi Akun Sistem"
      }
    }
  )

  // 1c. AUTH REGISTER (Pengguna pertama otomatis jadi SUPERADMIN)
  .post(
    "/auth/register",
    async ({ body, set }) => {
      try {
        const fullName = (body.fullName || "").trim();
        const username = (body.username || "").trim().toLowerCase();
        const pin = (body.pin || "").trim();
        const email = body.email ? body.email.trim().toLowerCase() : undefined;
        const phone = body.phone ? body.phone.trim() : undefined;
        const password = body.password ? body.password.trim() : undefined;

        if (!fullName || !username || !pin) {
          set.status = 400;
          return { success: false, error: "Nama lengkap, username, dan PIN wajib diisi" };
        }

        if (pin.length < 4) {
          set.status = 400;
          return { success: false, error: "PIN minimal harus 4 digit angka" };
        }

        // Get tenant
        const [tenant] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
        if (!tenant) throw new Error("Tenant utama belum dibuat di database");

        // Check if username or email already exists
        const [existing] = await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(
            or(
              eq(sql`LOWER(${schema.users.username})`, username),
              email ? eq(sql`LOWER(${schema.users.email})`, email) : sql`FALSE`
            )
          )
          .limit(1);

        if (existing) {
          set.status = 400;
          return { success: false, error: "Username atau email tersebut sudah terdaftar di sistem" };
        }

        // Count existing users to determine first user
        const [{ totalUsers }] = await db
          .select({ totalUsers: sql<number>`count(*)::int` })
          .from(schema.users);

        // First user auto-assigned SUPERADMIN (Highest Level)
        const isFirstUser = totalUsers === 0;
        const assignedRole = isFirstUser ? "SUPERADMIN" : (body.role || "GUEST");

        // Determine branch (first user or explicit ALL gets null / ALL)
        let targetBranchId: string | null = null;
        if (!isFirstUser && body.branchId && body.branchId !== "ALL") {
          targetBranchId = body.branchId;
        } else if (!isFirstUser && !body.branchId) {
          const [firstBranch] = await db.select({ id: schema.branches.id }).from(schema.branches).limit(1);
          targetBranchId = firstBranch?.id ?? null;
        }

        const [createdUser] = await db
          .insert(schema.users)
          .values({
            tenantId: tenant.id,
            branchId: targetBranchId,
            username,
            fullName,
            email: email || `${username}@apoteku.local`,
            phone,
            role: assignedRole,
            pin,
            passwordHash: password || pin,
            isActive: true
          })
          .returning();

        // Get branch details
        let branchName = "Apotek Hafidz Farma Pusat";
        let branchCode = "PUSAT";
        if (targetBranchId) {
          const [br] = await db
            .select({ name: schema.branches.name, code: schema.branches.code })
            .from(schema.branches)
            .where(eq(schema.branches.id, targetBranchId))
            .limit(1);
          if (br) {
            branchName = br.name;
            branchCode = br.code;
          }
        }

        const permissions = resolveEffectivePermissions(assignedRole as UserRole, []);
        const isAllAssigned = !createdUser.branchId || createdUser.branchId === "ALL";

        return {
          success: true,
          isFirstUser,
          message: isFirstUser
            ? `Pendaftaran berhasil! Karena Anda adalah pengguna pertama, akun otomatis ditetapkan sebagai SUPER ADMIN (Level Teratas).`
            : `Pendaftaran berhasil! Akun telah dibuat dengan peran ${assignedRole}.`,
          data: {
            user: {
              id: createdUser.id,
              tenantId: createdUser.tenantId,
              branchId: isAllAssigned ? "ALL" : createdUser.branchId,
              assignedBranchId: isAllAssigned ? "ALL" : createdUser.branchId,
              branchName: isAllAssigned ? "Semua Cabang" : branchName,
              branchCode: isAllAssigned ? "ALL" : branchCode,
              username: createdUser.username,
              fullName: createdUser.fullName,
              email: createdUser.email,
              phone: createdUser.phone,
              role: createdUser.role,
              permissions
            },
            token: `token-${createdUser.id}-${Date.now()}`
          }
        };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        fullName: t.String(),
        username: t.String(),
        pin: t.String(),
        email: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        password: t.Optional(t.String()),
        branchId: t.Optional(t.Nullable(t.String())),
        role: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Pendaftaran Pengguna Baru (Pengguna Pertama Otomatis Superadmin)"
      }
    }
  )

  // 1d. GOOGLE AUTH CONFIG (Get client ID for frontend Google Identity Services)
  .get(
    "/auth/google/config",
    ({ headers }) => {
      const clientId = (
        process.env.GOOGLE_CLIENT_ID ||
        process.env.PUBLIC_GOOGLE_CLIENT_ID ||
        ""
      ).trim();

      const host = (headers["x-forwarded-host"] as string) || (headers["host"] as string);
      const proto = (headers["x-forwarded-proto"] as string) || "http";
      let dynamicOrigin = host && !host.includes("3001") ? `${proto}://${host}` : undefined;
      if (dynamicOrigin && (dynamicOrigin.startsWith("https://") || dynamicOrigin.includes("ngrok") || dynamicOrigin.includes("trycloudflare"))) {
        try {
          const parsedOrigin = new URL(dynamicOrigin);
          parsedOrigin.port = "";
          dynamicOrigin = parsedOrigin.origin;
        } catch {}
      }

      const redirectUri =
        process.env.GOOGLE_REDIRECT_URI ||
        (dynamicOrigin ? `${dynamicOrigin}/api/auth/google/callback` : "http://localhost:5173/api/auth/google/callback");

      return {
        success: true,
        data: {
          clientId,
          redirectUri,
          isConfigured: Boolean(clientId)
        }
      };
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Ambil Konfigurasi Google OAuth Publik"
      }
    }
  )

  // 1e. GOOGLE AUTH VERIFY & LOGIN
  .post(
    "/auth/google",
    async ({ body, set }) => {
      try {
        const credential = body.credential || body.idToken;
        const accessToken = body.accessToken;

        if (!credential && !accessToken) {
          set.status = 400;
          return { success: false, error: "Google Credential atau Access Token wajib disertakan" };
        }

        let email = "";
        let fullName = "";
        let avatarUrl: string | undefined = undefined;

        if (accessToken) {
          // Verify access token by querying official Google UserInfo endpoint
          const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
            headers: { Authorization: `Bearer ${accessToken}` }
          });

          if (!userInfoRes.ok) {
            set.status = 401;
            return {
              success: false,
              error: "Token akses Google tidak valid atau otorisasi telah kedaluwarsa"
            };
          }

          const userProfile = (await userInfoRes.json()) as Record<string, any>;
          email = (userProfile.email || "").toLowerCase().trim();
          fullName = userProfile.name || userProfile.given_name || email.split("@")[0] || "Pengguna Google";
          avatarUrl = userProfile.picture || undefined;
        } else if (credential) {
          // Verify ID Token with Google official tokeninfo endpoint
          const googleRes = await fetch(
            `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
          );

          if (!googleRes.ok) {
            const errData = (await googleRes.json().catch(() => ({}))) as Record<string, any>;
            set.status = 401;
            return {
              success: false,
              error: errData.error_description || "Token Google tidak valid atau telah kedaluwarsa"
            };
          }

          const payload = (await googleRes.json()) as Record<string, any>;
          email = (payload.email || "").toLowerCase().trim();
          fullName = payload.name || payload.given_name || email.split("@")[0] || "Pengguna Google";
          avatarUrl = payload.picture || undefined;
        }

        if (!email) {
          set.status = 400;
          return { success: false, error: "Email Google tidak dapat diverifikasi dari akun Google Anda" };
        }

        // Fetch tenant
        const [tenant] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
        if (!tenant) throw new Error("Tenant utama belum dibuat di database");

        // 1. Check if user already exists with this email
        const [existingUser] = await db
          .select({
            id: schema.users.id,
            tenantId: schema.users.tenantId,
            branchId: schema.users.branchId,
            username: schema.users.username,
            fullName: schema.users.fullName,
            email: schema.users.email,
            phone: schema.users.phone,
            role: schema.users.role,
            customPermissions: schema.users.customPermissions,
            pin: schema.users.pin,
            avatarUrl: schema.users.avatarUrl,
            isActive: schema.users.isActive,
            branchName: schema.branches.name,
            branchCode: schema.branches.code
          })
          .from(schema.users)
          .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
          .where(eq(sql`LOWER(${schema.users.email})`, email))
          .limit(1);

        if (existingUser) {
          if (!existingUser.isActive) {
            set.status = 403;
            return { success: false, error: "Akun Anda dinonaktifkan. Hubungi Administrator." };
          }

          // Update avatar from Google if changed or new
          if (avatarUrl && existingUser.avatarUrl !== avatarUrl) {
            await db
              .update(schema.users)
              .set({ avatarUrl })
              .where(eq(schema.users.id, existingUser.id));
            existingUser.avatarUrl = avatarUrl;
          }

          const customUserPerms = ((existingUser.customPermissions as string[]) || []);
          const permissions = resolveEffectivePermissions(existingUser.role as UserRole, customUserPerms);

          const isAllAssigned = !existingUser.branchId || existingUser.branchId === "ALL";
          return {
            success: true,
            isNewUser: false,
            message: `Selamat datang kembali, ${existingUser.fullName}!`,
            data: {
              user: {
                id: existingUser.id,
                tenantId: existingUser.tenantId,
                branchId: isAllAssigned ? "ALL" : existingUser.branchId,
                assignedBranchId: isAllAssigned ? "ALL" : existingUser.branchId,
                branchName: isAllAssigned ? "Semua Cabang" : (existingUser.branchName || "Apotek Hafidz Farma Pusat"),
                branchCode: isAllAssigned ? "ALL" : (existingUser.branchCode || "PUSAT"),
                username: existingUser.username,
                fullName: existingUser.fullName,
                email: existingUser.email,
                phone: existingUser.phone,
                role: existingUser.role,
                pin: existingUser.pin || "123456",
                avatarUrl: existingUser.avatarUrl || avatarUrl,
                customPermissions: customUserPerms,
                permissions
              },
              token: `google-token-${existingUser.id}-${Date.now()}`
            }
          };
        }

        // 2. User doesn't exist -> Check if first user in database
        const [{ totalUsers }] = await db
          .select({ totalUsers: sql<number>`count(*)::int` })
          .from(schema.users);

        const isFirstUser = totalUsers === 0;
        const assignedRole = isFirstUser ? "SUPERADMIN" : "GUEST";

        // Generate clean username from email
        let baseUsername = email.split("@")[0].replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();
        if (baseUsername.length < 3) baseUsername = `user_${baseUsername}`;

        // Ensure username is unique
        const [usernameConflict] = await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(eq(sql`LOWER(${schema.users.username})`, baseUsername))
          .limit(1);

        if (usernameConflict) {
          baseUsername = `${baseUsername}_${Math.floor(100 + Math.random() * 900)}`;
        }

        // Target Branch (first user or ALL gets null / ALL)
        let targetBranchId: string | null = null;
        let branchName = "Semua Cabang";
        let branchCode = "ALL";

        if (!isFirstUser && body.branchId && body.branchId !== "ALL") {
          const [br] = await db
            .select({ id: schema.branches.id, name: schema.branches.name, code: schema.branches.code })
            .from(schema.branches)
            .where(eq(schema.branches.id, body.branchId))
            .limit(1);
          if (br) {
            targetBranchId = br.id;
            branchName = br.name;
            branchCode = br.code;
          }
        } else if (!isFirstUser && !body.branchId) {
          const [firstBranch] = await db
            .select({ id: schema.branches.id, name: schema.branches.name, code: schema.branches.code })
            .from(schema.branches)
            .limit(1);
          if (firstBranch) {
            targetBranchId = firstBranch.id;
            branchName = firstBranch.name;
            branchCode = firstBranch.code;
          }
        }

        const defaultPin = "123456";

        const [createdUser] = await db
          .insert(schema.users)
          .values({
            tenantId: tenant.id,
            branchId: targetBranchId,
            username: baseUsername,
            fullName,
            email,
            role: assignedRole,
            pin: defaultPin,
            passwordHash: defaultPin,
            avatarUrl,
            isActive: true
          })
          .returning();

        const permissions = resolveEffectivePermissions(assignedRole as UserRole, []);
        const isAllAssignedNew = !createdUser.branchId || createdUser.branchId === "ALL";

        return {
          success: true,
          isNewUser: true,
          isFirstUser,
          message: isFirstUser
            ? `Pendaftaran berhasil! Karena Anda adalah pengguna pertama, akun Google Anda otomatis ditetapkan sebagai SUPER ADMIN (Level Teratas).`
            : `Pendaftaran berhasil! Akun Google Anda terdaftar sebagai Tamu (GUEST). Menunggu persetujuan hak akses oleh Administrator/Owner.`,
          data: {
            user: {
              id: createdUser.id,
              tenantId: createdUser.tenantId,
              branchId: isAllAssignedNew ? "ALL" : createdUser.branchId,
              assignedBranchId: isAllAssignedNew ? "ALL" : createdUser.branchId,
              branchName: isAllAssignedNew ? "Semua Cabang" : branchName,
              branchCode: isAllAssignedNew ? "ALL" : branchCode,
              username: createdUser.username,
              fullName: createdUser.fullName,
              email: createdUser.email,
              phone: createdUser.phone,
              role: createdUser.role,
              pin: createdUser.pin || defaultPin,
              avatarUrl: createdUser.avatarUrl,
              customPermissions: [],
              permissions
            },
            token: `google-token-${createdUser.id}-${Date.now()}`
          }
        };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        credential: t.Optional(t.String()),
        idToken: t.Optional(t.String()),
        accessToken: t.Optional(t.String()),
        branchId: t.Optional(t.Nullable(t.String()))
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Autentikasi & Registrasi Menggunakan Akun Google"
      }
    }
  )

  // 1f. GOOGLE OAUTH 2.0 CALLBACK (Redirect Flow)
  .get(
    "/auth/google/callback",
    async ({ query, redirect, headers }) => {
      // 1. Resolve frontend origin dynamically (supports localhost & LAN / nip.io simultaneously)
      let frontendUrl = process.env.PUBLIC_FRONTEND_URL;

      if (query.state) {
        try {
          const parsedState = new URL(query.state);
          if (
            parsedState.hostname === "localhost" ||
            parsedState.hostname === "127.0.0.1" ||
            parsedState.hostname.endsWith(".nip.io") ||
            parsedState.hostname.includes("ngrok") ||
            parsedState.hostname.includes("trycloudflare") ||
            parsedState.hostname.endsWith(".vercel.app") ||
            /^192\.168\.\d+\.\d+$/.test(parsedState.hostname) ||
            /^10\.\d+\.\d+\.\d+$/.test(parsedState.hostname) ||
            /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(parsedState.hostname)
          ) {
            frontendUrl = parsedState.origin;
          }
        } catch {
          // Ignore invalid state URL
        }
      }

      if (!frontendUrl) {
        const proto = (headers["x-forwarded-proto"] as string) || "http";
        const host = (headers["x-forwarded-host"] as string) || (headers["host"] as string);
        if (host && !host.includes("3001")) {
          frontendUrl = `${proto}://${host}`;
        } else {
          frontendUrl = "http://localhost:5173";
        }
      }

      // 2. Resolve matching redirectUri for Google Token Exchange
      const redirectUri = `${frontendUrl}/api/auth/google/callback`;

      try {
        const code = query.code;
        const error = query.error;

        if (error) {
          return redirect(`${frontendUrl}/login?error=${encodeURIComponent(`Google login dibatalkan: ${error}`)}`, 302);
        }

        if (!code) {
          return redirect(`${frontendUrl}/login?error=${encodeURIComponent("Authorization code Google tidak ditemukan")}`, 302);
        }

        const clientId = (
          process.env.GOOGLE_CLIENT_ID ||
          process.env.PUBLIC_GOOGLE_CLIENT_ID ||
          ""
        ).trim();

        const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();

        if (!clientId || !clientSecret) {
          return redirect(
            `${frontendUrl}/login?error=${encodeURIComponent("Konfigurasi Google OAuth belum diatur di server (.env)")}`,
            302
          );
        }

        // Exchange code for tokens with Google
        const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: "authorization_code"
          })
        });

        if (!tokenRes.ok) {
          const errData = (await tokenRes.json().catch(() => ({}))) as Record<string, any>;
          const errMsg = errData.error_description || errData.error || "Gagal menukar token dengan Google";
          return redirect(`${frontendUrl}/login?error=${encodeURIComponent(errMsg)}`, 302);
        }

        const tokenData = (await tokenRes.json()) as Record<string, any>;
        const accessToken = tokenData.access_token;

        // Fetch user profile from Google UserInfo
        const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
          headers: { Authorization: `Bearer ${accessToken}` }
        });

        if (!userInfoRes.ok) {
          return redirect(`${frontendUrl}/login?error=${encodeURIComponent("Gagal mengambil profil pengguna dari Google")}`, 302);
        }

        const userProfile = (await userInfoRes.json()) as Record<string, any>;
        const email = (userProfile.email || "").toLowerCase().trim();
        const fullName = userProfile.name || userProfile.given_name || email.split("@")[0] || "Pengguna Google";
        const avatarUrl = userProfile.picture || undefined;

        if (!email) {
          return redirect(`${frontendUrl}/login?error=${encodeURIComponent("Email tidak ditemukan dari akun Google Anda")}`, 302);
        }

        // Fetch tenant
        const [tenant] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
        if (!tenant) {
          return redirect(`${frontendUrl}/login?error=${encodeURIComponent("Tenant utama belum dibuat di database")}`, 302);
        }

        // 1. Check if user already exists
        const [existingUser] = await db
          .select({
            id: schema.users.id,
            tenantId: schema.users.tenantId,
            branchId: schema.users.branchId,
            username: schema.users.username,
            fullName: schema.users.fullName,
            email: schema.users.email,
            phone: schema.users.phone,
            role: schema.users.role,
            customPermissions: schema.users.customPermissions,
            pin: schema.users.pin,
            avatarUrl: schema.users.avatarUrl,
            isActive: schema.users.isActive,
            branchName: schema.branches.name,
            branchCode: schema.branches.code
          })
          .from(schema.users)
          .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
          .where(eq(sql`LOWER(${schema.users.email})`, email))
          .limit(1);

        let activeUserPayload: any = null;

        if (existingUser) {
          if (!existingUser.isActive) {
            return redirect(`${frontendUrl}/login?error=${encodeURIComponent("Akun dinonaktifkan. Hubungi Administrator.")}`, 302);
          }

          if (avatarUrl && existingUser.avatarUrl !== avatarUrl) {
            await db
              .update(schema.users)
              .set({ avatarUrl })
              .where(eq(schema.users.id, existingUser.id));
            existingUser.avatarUrl = avatarUrl;
          }

          const customUserPerms = ((existingUser.customPermissions as string[]) || []);
          const permissions = resolveEffectivePermissions(existingUser.role as UserRole, customUserPerms);

          activeUserPayload = {
            id: existingUser.id,
            tenantId: existingUser.tenantId,
            branchId: existingUser.branchId,
            branchName: existingUser.branchName || "Apotek Hafidz Farma Pusat",
            branchCode: existingUser.branchCode || "PUSAT",
            username: existingUser.username,
            fullName: existingUser.fullName,
            email: existingUser.email,
            phone: existingUser.phone,
            role: existingUser.role,
            pin: existingUser.pin || "123456",
            avatarUrl: existingUser.avatarUrl || avatarUrl,
            customPermissions: customUserPerms,
            permissions,
            isFirstUser: false
          };
        } else {
          // Check if first user in database
          const [{ totalUsers }] = await db
            .select({ totalUsers: sql<number>`count(*)::int` })
            .from(schema.users);

          const isFirstUser = totalUsers === 0;
          const assignedRole = isFirstUser ? "SUPERADMIN" : "GUEST";

          let baseUsername = email.split("@")[0].replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();
          if (baseUsername.length < 3) baseUsername = `user_${baseUsername}`;

          const [usernameConflict] = await db
            .select({ id: schema.users.id })
            .from(schema.users)
            .where(eq(sql`LOWER(${schema.users.username})`, baseUsername))
            .limit(1);

          if (usernameConflict) {
            baseUsername = `${baseUsername}_${Math.floor(100 + Math.random() * 900)}`;
          }

          const [firstBranch] = await db
            .select({ id: schema.branches.id, name: schema.branches.name, code: schema.branches.code })
            .from(schema.branches)
            .limit(1);

          const defaultPin = "123456";

          const [newUser] = await db
            .insert(schema.users)
            .values({
              tenantId: tenant.id,
              branchId: firstBranch?.id,
              username: baseUsername,
              fullName,
              email,
              role: assignedRole,
              pin: defaultPin,
              passwordHash: defaultPin,
              avatarUrl,
              isActive: true
            })
            .returning();

          const permissions = resolveEffectivePermissions(assignedRole as UserRole, []);

          activeUserPayload = {
            id: newUser.id,
            tenantId: newUser.tenantId,
            branchId: newUser.branchId,
            branchName: firstBranch?.name || "Apotek Hafidz Farma Pusat",
            branchCode: firstBranch?.code || "PUSAT",
            username: newUser.username,
            fullName: newUser.fullName,
            email: newUser.email,
            phone: newUser.phone,
            role: newUser.role,
            pin: newUser.pin || defaultPin,
            avatarUrl: newUser.avatarUrl,
            customPermissions: [],
            permissions,
            isFirstUser
          };
        }

        const sessionToken = `google-session-${activeUserPayload.id}-${Date.now()}`;
        const encodedUser = encodeURIComponent(JSON.stringify(activeUserPayload));

        return redirect(`${frontendUrl}/login?google_success=true&token=${sessionToken}&user_data=${encodedUser}`, 302);
      } catch (err: any) {
        return redirect(`${frontendUrl}/login?error=${encodeURIComponent(err.message || "Terjadi kesalahan autentikasi Google")}`, 302);
      }
    },
    {
      query: t.Object({
        code: t.Optional(t.String()),
        error: t.Optional(t.String()),
        state: t.Optional(t.String()),
        scope: t.Optional(t.String()),
        authuser: t.Optional(t.String()),
        prompt: t.Optional(t.String()),
        iss: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Callback Otorisasi Google OAuth 2.0"
      }
    }
  )

  // 2. GET ALL USERS
  .get(
    "/users",
    async ({ query }) => {
      try {
        const usersList = await db
          .select({
            id: schema.users.id,
            tenantId: schema.users.tenantId,
            username: schema.users.username,
            fullName: schema.users.fullName,
            email: schema.users.email,
            phone: schema.users.phone,
            role: schema.users.role,
            customPermissions: schema.users.customPermissions,
            pin: schema.users.pin,
            avatarUrl: schema.users.avatarUrl,
            isActive: schema.users.isActive,
            branchId: schema.users.branchId,
            branchName: schema.branches.name
          })
          .from(schema.users)
          .leftJoin(schema.branches, eq(schema.users.branchId, schema.branches.id))
          .orderBy(schema.users.fullName);

        return {
          success: true,
          data: usersList.map((u) => {
            const customUserPerms = (u.customPermissions as string[]) || [];
            const permissions = resolveEffectivePermissions(u.role as UserRole, customUserPerms);
            const isAllAssigned = !u.branchId || u.branchId === "ALL";
            return {
              id: u.id,
              tenantId: u.tenantId,
              username: u.username,
              fullName: u.fullName,
              email: u.email || `${u.username}@hafidzfarma.com`,
              phone: u.phone || "081234567890",
              role: u.role,
              customPermissions: customUserPerms,
              permissions,
              branchId: isAllAssigned ? "ALL" : u.branchId,
              assignedBranchId: isAllAssigned ? "ALL" : u.branchId,
              branchName: isAllAssigned ? "Semua Cabang" : (u.branchName || "Apotek Hafidz Farma Pusat"),
              hasPin: Boolean(u.pin),
              avatarUrl: u.avatarUrl || undefined,
              isActive: u.isActive
            };
          })
        };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Daftar Seluruh Pengguna & Pegawai Apotek"
      }
    }
  )

  // 3. CREATE USER
  .post(
    "/users",
    async ({ body, set }) => {
      try {
        const [tenant] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
        if (!tenant) throw new Error("Tenant not found");

        const targetBranchId = (!body.branchId || body.branchId === "ALL") ? null : body.branchId;

        const [created] = await db
          .insert(schema.users)
          .values({
            tenantId: tenant.id,
            branchId: targetBranchId,
            username: body.username.trim().toLowerCase(),
            fullName: body.fullName.trim(),
            email: body.email,
            phone: body.phone,
            role: body.role,
            pin: body.pin || "123456",
            avatarUrl: body.avatarUrl,
            isActive: true
          })
          .returning();

        return {
          success: true,
          message: `Pengguna ${created.fullName} berhasil ditambahkan`,
          data: {
            ...created,
            branchId: targetBranchId ? created.branchId : "ALL",
            assignedBranchId: targetBranchId ? created.branchId : "ALL",
            branchName: targetBranchId ? "Cabang Apotek" : "Semua Cabang"
          }
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        username: t.String(),
        fullName: t.String(),
        email: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        role: t.String(),
        pin: t.Optional(t.String()),
        branchId: t.Optional(t.Nullable(t.String())),
        avatarUrl: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Tambah Pengguna Pegawai Baru"
      }
    }
  )

  // 3b. UPDATE USER (UBAH ROLE / CABANG / STATUS OLEH SUPERADMIN / OWNER)
  .put(
    "/users/:id",
    async ({ params, body, headers, set }) => {
      try {
        const callerRole = (headers["x-user-role"] || "").toUpperCase();
        if (callerRole !== "SUPERADMIN" && callerRole !== "OWNER") {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Hanya Pemilik Apotek (Owner) atau Super Admin yang berhak mengubah wewenang dan akun staf."
          };
        }

        const updateData: Record<string, any> = {};
        if (body.role !== undefined) updateData.role = body.role;
        if (body.branchId !== undefined) {
          updateData.branchId = (!body.branchId || body.branchId === "ALL") ? null : body.branchId;
        }
        if (body.fullName !== undefined) updateData.fullName = body.fullName.trim();
        if (body.email !== undefined) updateData.email = body.email.trim();
        if (body.phone !== undefined) updateData.phone = body.phone.trim();
        if (body.pin !== undefined) updateData.pin = body.pin.trim();
        if (body.isActive !== undefined) updateData.isActive = body.isActive;
        if (body.customPermissions !== undefined) updateData.customPermissions = body.customPermissions;

        const [updated] = await db
          .update(schema.users)
          .set(updateData)
          .where(eq(schema.users.id, params.id))
          .returning();

        if (!updated) {
          set.status = 404;
          return { success: false, error: "Pengguna tidak ditemukan" };
        }

        invalidateUserPermsCache(params.id);

        const customUserPerms = (updated.customPermissions as string[]) || [];
        const permissions = resolveEffectivePermissions(updated.role as UserRole, customUserPerms);
        const isAllAssigned = !updated.branchId || updated.branchId === "ALL";

        return {
          success: true,
          message: `Hak akses / data pengguna ${updated.fullName} berhasil diperbarui`,
          data: {
            ...updated,
            branchId: isAllAssigned ? "ALL" : updated.branchId,
            assignedBranchId: isAllAssigned ? "ALL" : updated.branchId,
            branchName: isAllAssigned ? "Semua Cabang" : (updated.branchId ? "Cabang Apotek" : "Semua Cabang"),
            customPermissions: customUserPerms,
            permissions
          }
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        role: t.Optional(t.String()),
        branchId: t.Optional(t.Nullable(t.String())),
        fullName: t.Optional(t.String()),
        email: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        pin: t.Optional(t.String()),
        isActive: t.Optional(t.Boolean()),
        customPermissions: t.Optional(t.Array(t.String()))
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Perbarui Role / Hak Akses Pengguna"
      }
    }
  )

  // 3c. DELETE USER
  .delete(
    "/users/:id",
    async ({ params, headers, set }) => {
      try {
        const callerRole = (headers["x-user-role"] || "").toUpperCase();
        if (callerRole !== "SUPERADMIN" && callerRole !== "OWNER") {
          set.status = 403;
          return {
            success: false,
            error: "Akses ditolak: Hanya Pemilik Apotek (Owner) atau Super Admin yang berhak menghapus akun staf."
          };
        }

        const [deleted] = await db
          .delete(schema.users)
          .where(eq(schema.users.id, params.id))
          .returning();

        if (!deleted) {
          set.status = 404;
          return { success: false, error: "Pengguna tidak ditemukan" };
        }

        return {
          success: true,
          message: `Pengguna ${deleted.fullName} berhasil dihapus`
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      params: t.Object({ id: t.String() }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Hapus Pengguna dari Sistem"
      }
    }
  )

  // 4. TENANT (GET & UPDATE MASTER ORGANISASI)
  .get(
    "/tenant",
    async ({ headers }) => {
      try {
        const headerTenantId = headers["x-tenant-id"];
        let tenantRow: typeof schema.tenants.$inferSelect | undefined;
        if (headerTenantId && /^[0-9a-fA-F-]{36}$/.test(headerTenantId)) {
          const [found] = await db
            .select()
            .from(schema.tenants)
            .where(eq(schema.tenants.id, headerTenantId))
            .limit(1);
          tenantRow = found;
        }
        if (!tenantRow) {
          const [first] = await db.select().from(schema.tenants).limit(1);
          tenantRow = first;
        }
        if (!tenantRow) {
          return { success: false, error: "Data tenant belum ditemukan di database" };
        }
        const rawAccounts = Array.isArray(tenantRow.bankAccounts)
          ? tenantRow.bankAccounts
          : (typeof tenantRow.bankAccounts === "string" ? JSON.parse(tenantRow.bankAccounts || "[]") : []);
        const primaryAcc = rawAccounts.find((a: any) => a.isDefault) || rawAccounts[0] || {
          bank: "BRI",
          accountNumber: "0123-01-000456-50-8",
          accountHolder: tenantRow.name,
          isDefault: true
        };

        return {
          success: true,
          data: {
            id: tenantRow.id,
            code: tenantRow.code,
            name: tenantRow.name,
            legalName: tenantRow.legalName || "PT Putra Mufti Sejahtera",
            tagline: tenantRow.tagline || "Ikhtiar Sehat Keluarga",
            logoUrl: tenantRow.logoUrl || "/uploads/branding/1794931507963_ahf.png",
            pharmacistName: tenantRow.pharmacistName || "apt. Ghina Nadhifah, S.Farm.",
            responsiblePerson: tenantRow.responsiblePerson || tenantRow.pharmacistName || "apt. Ghina Nadhifah, S.Farm.",
            sipaNumber: tenantRow.sipaNumber || "500.16.7.2/0289/SIPA/DPMPTSP/II/2026",
            sipaExpiry: tenantRow.sipaExpiry || "2029-12-31",
            siaNumber: tenantRow.siaNumber || "503/0124/SIA/DPMPTSP/2024",
            nib: tenantRow.nib || "1234000567891",
            npwp: tenantRow.npwp || "01.234.567.8-123.000",
            address: tenantRow.address || "Jl. Letjen Ibrahim Adjie No. 125 Indihiang",
            city: tenantRow.city || "Tasikmalaya",
            province: tenantRow.province || "Jawa Barat",
            postalCode: tenantRow.postalCode || "46151",
            phone: tenantRow.phone || "081221672110",
            whatsapp: tenantRow.whatsapp || "081221672110",
            email: tenantRow.email || "hafidzfarmaapotek@gmail.com",
            website: tenantRow.website || "https://hafidzfarma.com",
            bankName: primaryAcc.bank || "BRI",
            bankAccountNumber: primaryAcc.accountNumber || "0123-01-000456-50-8",
            bankAccountHolder: primaryAcc.accountHolder || tenantRow.name,
            bankAccounts: rawAccounts,
            signatureUrl: tenantRow.signatureUrl || "/uploads/signatures/1794931571561_Untitled_design.png",
            stampUrl: tenantRow.stampUrl || "/uploads/branding/1794931676593_pngtree-example-sample-grungy-stamp-vector-png-image_15560590.png",
            receiptHeader: tenantRow.receiptHeader || "APOTEK HAFIDZ FARMA\nJl. Letjen Ibrahim Adjie No. 125 Indihiang, Kota Tasikmalaya\nTelp / WA: 081221672110",
            receiptFooter: tenantRow.receiptFooter || "Semoga Lekas Sembuh & Terima Kasih\nObat yang sudah dibeli tidak dapat ditukar/dikembalikan",
            taxPercent: Number(tenantRow.taxPercent || 11),
            defaultTuslah: Number(tenantRow.defaultTuslah || 1000),
            defaultEmbalase: Number(tenantRow.defaultEmbalase || 500),
            isActive: tenantRow.isActive,
            createdAt: tenantRow.createdAt
          }
        };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Ambil Profil Organisasi / Tenant Utama"
      }
    }
  )

  .put(
    "/tenant",
    async ({ body, set }) => {
      try {
        let targetId = body.id;
        if (!targetId || !/^[0-9a-fA-F-]{36}$/.test(targetId)) {
          const [first] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
          if (!first) {
            set.status = 404;
            return { success: false, error: "Tenant tidak ditemukan" };
          }
          targetId = first.id;
        }

        const updatePayload: Record<string, any> = {};
        if (body.code !== undefined) updatePayload.code = body.code.trim().toUpperCase();
        if (body.name !== undefined) updatePayload.name = body.name.trim();
        if (body.legalName !== undefined) updatePayload.legalName = body.legalName?.trim() || null;
        if (body.tagline !== undefined) updatePayload.tagline = body.tagline?.trim() || null;
        if (body.logoUrl !== undefined) updatePayload.logoUrl = body.logoUrl?.trim() || null;
        if (body.pharmacistName !== undefined) updatePayload.pharmacistName = body.pharmacistName?.trim() || null;
        if (body.responsiblePerson !== undefined) updatePayload.responsiblePerson = body.responsiblePerson?.trim() || null;
        if (body.sipaNumber !== undefined) updatePayload.sipaNumber = body.sipaNumber?.trim() || null;
        if (body.sipaExpiry !== undefined) updatePayload.sipaExpiry = body.sipaExpiry?.trim() || null;
        if (body.siaNumber !== undefined) updatePayload.siaNumber = body.siaNumber?.trim() || null;
        if (body.nib !== undefined) updatePayload.nib = body.nib?.trim() || null;
        if (body.npwp !== undefined) updatePayload.npwp = body.npwp?.trim() || null;
        if (body.address !== undefined) updatePayload.address = body.address?.trim() || null;
        if (body.city !== undefined) updatePayload.city = body.city?.trim() || null;
        if (body.province !== undefined) updatePayload.province = body.province?.trim() || null;
        if (body.postalCode !== undefined) updatePayload.postalCode = body.postalCode?.trim() || null;
        if (body.phone !== undefined) updatePayload.phone = body.phone?.trim() || null;
        if (body.whatsapp !== undefined) updatePayload.whatsapp = body.whatsapp?.trim() || null;
        if (body.email !== undefined) updatePayload.email = body.email?.trim() || null;
        if (body.website !== undefined) updatePayload.website = body.website?.trim() || null;
        if (body.bankAccounts !== undefined) {
          updatePayload.bankAccounts = typeof body.bankAccounts === "string" ? JSON.parse(body.bankAccounts) : body.bankAccounts;
        }
        if (body.signatureUrl !== undefined) updatePayload.signatureUrl = body.signatureUrl?.trim() || null;
        if (body.stampUrl !== undefined) updatePayload.stampUrl = body.stampUrl?.trim() || null;
        if (body.receiptHeader !== undefined) updatePayload.receiptHeader = body.receiptHeader || null;
        if (body.receiptFooter !== undefined) updatePayload.receiptFooter = body.receiptFooter || null;
        if (body.taxPercent !== undefined) updatePayload.taxPercent = String(Number(body.taxPercent));
        if (body.defaultTuslah !== undefined) updatePayload.defaultTuslah = String(Number(body.defaultTuslah));
        if (body.defaultEmbalase !== undefined) updatePayload.defaultEmbalase = String(Number(body.defaultEmbalase));
        if (body.isActive !== undefined) updatePayload.isActive = Boolean(body.isActive);

        const [updated] = await db
          .update(schema.tenants)
          .set(updatePayload)
          .where(eq(schema.tenants.id, targetId))
          .returning();

        if (!updated) {
          set.status = 404;
          return { success: false, error: "Tenant tidak ditemukan" };
        }

        const rawUpdatedAccounts = Array.isArray(updated.bankAccounts)
          ? updated.bankAccounts
          : (typeof updated.bankAccounts === "string" ? JSON.parse(updated.bankAccounts || "[]") : []);
        const primaryUpdatedAcc = rawUpdatedAccounts.find((a: any) => a.isDefault) || rawUpdatedAccounts[0] || {
          bank: "BRI",
          accountNumber: "0123-01-000456-50-8",
          accountHolder: updated.name,
          isDefault: true
        };

        return {
          success: true,
          message: `Data organisasi "${updated.name}" berhasil diperbarui`,
          data: {
            id: updated.id,
            code: updated.code,
            name: updated.name,
            legalName: updated.legalName || "PT Putra Mufti Sejahtera",
            tagline: updated.tagline || "Ikhtiar Sehat Keluarga",
            logoUrl: updated.logoUrl || "/uploads/branding/1794931507963_ahf.png",
            pharmacistName: updated.pharmacistName || "apt. Ghina Nadhifah, S.Farm.",
            responsiblePerson: updated.responsiblePerson || updated.pharmacistName || "apt. Ghina Nadhifah, S.Farm.",
            sipaNumber: updated.sipaNumber || "500.16.7.2/0289/SIPA/DPMPTSP/II/2026",
            sipaExpiry: updated.sipaExpiry || "2029-12-31",
            siaNumber: updated.siaNumber || "503/0124/SIA/DPMPTSP/2024",
            nib: updated.nib || "1234000567891",
            npwp: updated.npwp || "01.234.567.8-123.000",
            address: updated.address || "Jl. Letjen Ibrahim Adjie No. 125 Indihiang",
            city: updated.city || "Tasikmalaya",
            province: updated.province || "Jawa Barat",
            postalCode: updated.postalCode || "46151",
            phone: updated.phone || "081221672110",
            whatsapp: updated.whatsapp || "081221672110",
            email: updated.email || "hafidzfarmaapotek@gmail.com",
            website: updated.website || "https://hafidzfarma.com",
            bankName: primaryUpdatedAcc.bank || "BRI",
            bankAccountNumber: primaryUpdatedAcc.accountNumber || "0123-01-000456-50-8",
            bankAccountHolder: primaryUpdatedAcc.accountHolder || updated.name,
            bankAccounts: rawUpdatedAccounts,
            signatureUrl: updated.signatureUrl || "/uploads/signatures/1794931571561_Untitled_design.png",
            stampUrl: updated.stampUrl || "/uploads/branding/1794931676593_pngtree-example-sample-grungy-stamp-vector-png-image_15560590.png",
            receiptHeader: updated.receiptHeader || "APOTEK HAFIDZ FARMA\nJl. Letjen Ibrahim Adjie No. 125 Indihiang, Kota Tasikmalaya\nTelp / WA: 081221672110",
            receiptFooter: updated.receiptFooter || "Semoga Lekas Sembuh & Terima Kasih\nObat yang sudah dibeli tidak dapat ditukar/dikembalikan",
            taxPercent: Number(updated.taxPercent || 11),
            defaultTuslah: Number(updated.defaultTuslah || 1000),
            defaultEmbalase: Number(updated.defaultEmbalase || 500),
            isActive: updated.isActive,
            createdAt: updated.createdAt
          }
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        id: t.Optional(t.String()),
        code: t.Optional(t.String()),
        name: t.Optional(t.String()),
        legalName: t.Optional(t.String()),
        tagline: t.Optional(t.String()),
        logoUrl: t.Optional(t.String()),
        pharmacistName: t.Optional(t.String()),
        responsiblePerson: t.Optional(t.String()),
        sipaNumber: t.Optional(t.String()),
        sipaExpiry: t.Optional(t.String()),
        siaNumber: t.Optional(t.String()),
        nib: t.Optional(t.String()),
        npwp: t.Optional(t.String()),
        address: t.Optional(t.String()),
        city: t.Optional(t.String()),
        province: t.Optional(t.String()),
        postalCode: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        whatsapp: t.Optional(t.String()),
        email: t.Optional(t.String()),
        website: t.Optional(t.String()),
        bankName: t.Optional(t.String()),
        bankAccountNumber: t.Optional(t.String()),
        bankAccountHolder: t.Optional(t.String()),
        bankAccounts: t.Optional(t.Any()),
        signatureUrl: t.Optional(t.String()),
        stampUrl: t.Optional(t.String()),
        receiptHeader: t.Optional(t.String()),
        receiptFooter: t.Optional(t.String()),
        taxPercent: t.Optional(t.Union([t.Number(), t.String()])),
        defaultTuslah: t.Optional(t.Union([t.Number(), t.String()])),
        defaultEmbalase: t.Optional(t.Union([t.Number(), t.String()])),
        isActive: t.Optional(t.Boolean())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Perbarui Data Organisasi / Tenant (Superadmin & Owner)"
      }
    }
  )

  // 5. GET ALL BRANCHES (BESERTA LOKASI INVENTORI PER CABANG)
  .get(
    "/branches",
    async () => {
      try {
        const [branchList, locationList] = await Promise.all([
          db
            .select({
              id: schema.branches.id,
              tenantId: schema.branches.tenantId,
              code: schema.branches.code,
              name: schema.branches.name,
              address: schema.branches.address,
              phone: schema.branches.phone,
              receiptHeader: schema.branches.receiptHeader,
              receiptFooter: schema.branches.receiptFooter,
              createdAt: schema.branches.createdAt
            })
            .from(schema.branches)
            .orderBy(schema.branches.code),
          db
            .select({
              id: schema.inventoryLocations.id,
              tenantId: schema.inventoryLocations.tenantId,
              branchId: schema.inventoryLocations.branchId,
              code: schema.inventoryLocations.code,
              name: schema.inventoryLocations.name,
              isDefault: schema.inventoryLocations.isDefault,
              isActive: schema.inventoryLocations.isActive
            })
            .from(schema.inventoryLocations)
            .orderBy(schema.inventoryLocations.code)
        ]);

        const locationsByBranch = new Map<string, typeof locationList>();
        for (const loc of locationList) {
          const list = locationsByBranch.get(loc.branchId) || [];
          list.push(loc);
          locationsByBranch.set(loc.branchId, list);
        }

        return {
          success: true,
          data: branchList.map((b) => ({
            id: b.id,
            tenantId: b.tenantId,
            code: b.code,
            name: b.name,
            address: b.address || "",
            phone: b.phone || "",
            receiptHeader: b.receiptHeader || b.name,
            receiptFooter: b.receiptFooter || "Semoga lekas sembuh. Terima kasih.",
            createdAt: b.createdAt,
            locations: locationsByBranch.get(b.id) || []
          }))
        };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Daftar Seluruh Cabang Apotek & Titik Lokasi Inventori"
      }
    }
  )

  // 5b. CREATE NEW BRANCH (+ OPSIONAL LOKASI INVENTORI DEFAULT)
  .post(
    "/branches",
    async ({ body, set }) => {
      try {
        const [tenant] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
        if (!tenant) {
          set.status = 400;
          return { success: false, error: "Tenant belum tersedia di database" };
        }

        const code = body.code.trim().toUpperCase();
        const name = body.name.trim();
        if (!code || !name) {
          set.status = 400;
          return { success: false, error: "Kode cabang dan nama cabang wajib diisi" };
        }

        const [createdBranch] = await db
          .insert(schema.branches)
          .values({
            tenantId: tenant.id,
            code,
            name,
            address: body.address?.trim() || null,
            phone: body.phone?.trim() || null,
            receiptHeader: body.receiptHeader?.trim() || name,
            receiptFooter: body.receiptFooter?.trim() || "Semoga lekas sembuh. Terima kasih."
          })
          .returning();

        const createdLocations: any[] = [];
        if (body.createDefaultLocation !== false) {
          const locCode = (body.defaultLocationCode || `${code}-UTAMA`).trim().toUpperCase();
          const locName = (body.defaultLocationName || `Etalase & Gudang ${name}`).trim();
          const [loc] = await db
            .insert(schema.inventoryLocations)
            .values({
              tenantId: tenant.id,
              branchId: createdBranch.id,
              code: locCode,
              name: locName,
              isDefault: true,
              isActive: true
            })
            .returning();
          if (loc) createdLocations.push(loc);
        }

        return {
          success: true,
          message: `Cabang "${createdBranch.name}" berhasil ditambahkan`,
          data: {
            ...createdBranch,
            locations: createdLocations
          }
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        code: t.String(),
        name: t.String(),
        address: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        receiptHeader: t.Optional(t.String()),
        receiptFooter: t.Optional(t.String()),
        createDefaultLocation: t.Optional(t.Boolean()),
        defaultLocationCode: t.Optional(t.String()),
        defaultLocationName: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Tambah Cabang Baru Beserta Lokasi Inventori Utama"
      }
    }
  )

  // 5c. UPDATE BRANCH
  .put(
    "/branches/:id",
    async ({ params, body, set }) => {
      try {
        const updatePayload: Record<string, any> = {};
        if (body.code !== undefined) updatePayload.code = body.code.trim().toUpperCase();
        if (body.name !== undefined) updatePayload.name = body.name.trim();
        if (body.address !== undefined) updatePayload.address = body.address.trim();
        if (body.phone !== undefined) updatePayload.phone = body.phone.trim();
        if (body.receiptHeader !== undefined) updatePayload.receiptHeader = body.receiptHeader.trim();
        if (body.receiptFooter !== undefined) updatePayload.receiptFooter = body.receiptFooter.trim();

        const [updated] = await db
          .update(schema.branches)
          .set(updatePayload)
          .where(eq(schema.branches.id, params.id))
          .returning();

        if (!updated) {
          set.status = 404;
          return { success: false, error: "Cabang tidak ditemukan" };
        }

        const branchLocations = await db
          .select()
          .from(schema.inventoryLocations)
          .where(eq(schema.inventoryLocations.branchId, updated.id))
          .orderBy(schema.inventoryLocations.code);

        return {
          success: true,
          message: `Cabang ${updated.name} berhasil diperbarui`,
          data: {
            ...updated,
            locations: branchLocations
          }
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        code: t.Optional(t.String()),
        name: t.Optional(t.String()),
        address: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        receiptHeader: t.Optional(t.String()),
        receiptFooter: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Perbarui Informasi Cabang Apotek"
      }
    }
  )

  // 6. INVENTORY LOCATIONS (LOKASI SIMPAN STOK PER CABANG)
  .get(
    "/inventory-locations",
    async ({ query }) => {
      try {
        const branchId = query.branch_id;
        const rows = await db
          .select({
            id: schema.inventoryLocations.id,
            tenantId: schema.inventoryLocations.tenantId,
            branchId: schema.inventoryLocations.branchId,
            code: schema.inventoryLocations.code,
            name: schema.inventoryLocations.name,
            isDefault: schema.inventoryLocations.isDefault,
            isActive: schema.inventoryLocations.isActive,
            branchName: schema.branches.name,
            branchCode: schema.branches.code
          })
          .from(schema.inventoryLocations)
          .leftJoin(schema.branches, eq(schema.inventoryLocations.branchId, schema.branches.id))
          .where(branchId ? eq(schema.inventoryLocations.branchId, branchId) : undefined)
          .orderBy(schema.inventoryLocations.code);

        return {
          success: true,
          data: rows
        };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      query: t.Object({
        branch_id: t.Optional(t.String())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Daftar Lokasi Penyimpanan Inventori (Etalase / Gudang)"
      }
    }
  )

  .post(
    "/inventory-locations",
    async ({ body, set }) => {
      try {
        const [tenant] = await db.select({ id: schema.tenants.id }).from(schema.tenants).limit(1);
        if (!tenant) {
          set.status = 400;
          return { success: false, error: "Tenant tidak ditemukan" };
        }

        const code = body.code.trim().toUpperCase();
        const name = body.name.trim();
        if (!body.branchId || !code || !name) {
          set.status = 400;
          return { success: false, error: "Cabang, kode lokasi, dan nama lokasi wajib diisi" };
        }

        if (body.isDefault) {
          await db
            .update(schema.inventoryLocations)
            .set({ isDefault: false })
            .where(eq(schema.inventoryLocations.branchId, body.branchId));
        }

        const [created] = await db
          .insert(schema.inventoryLocations)
          .values({
            tenantId: tenant.id,
            branchId: body.branchId,
            code,
            name,
            isDefault: Boolean(body.isDefault),
            isActive: body.isActive !== false
          })
          .returning();

        return {
          success: true,
          message: `Lokasi inventori "${created.name}" berhasil ditambahkan`,
          data: created
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        branchId: t.String(),
        code: t.String(),
        name: t.String(),
        isDefault: t.Optional(t.Boolean()),
        isActive: t.Optional(t.Boolean())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Tambah Lokasi Penyimpanan Inventori Baru pada Cabang"
      }
    }
  )

  .put(
    "/inventory-locations/:id",
    async ({ params, body, set }) => {
      try {
        const [existing] = await db
          .select()
          .from(schema.inventoryLocations)
          .where(eq(schema.inventoryLocations.id, params.id))
          .limit(1);

        if (!existing) {
          set.status = 404;
          return { success: false, error: "Lokasi inventori tidak ditemukan" };
        }

        const targetBranchId = body.branchId || existing.branchId;
        if (body.isDefault) {
          await db
            .update(schema.inventoryLocations)
            .set({ isDefault: false })
            .where(eq(schema.inventoryLocations.branchId, targetBranchId));
        }

        const updatePayload: Record<string, any> = {};
        if (body.branchId !== undefined) updatePayload.branchId = body.branchId;
        if (body.code !== undefined) updatePayload.code = body.code.trim().toUpperCase();
        if (body.name !== undefined) updatePayload.name = body.name.trim();
        if (body.isDefault !== undefined) updatePayload.isDefault = Boolean(body.isDefault);
        if (body.isActive !== undefined) updatePayload.isActive = Boolean(body.isActive);

        const [updated] = await db
          .update(schema.inventoryLocations)
          .set(updatePayload)
          .where(eq(schema.inventoryLocations.id, params.id))
          .returning();

        return {
          success: true,
          message: `Lokasi inventori "${updated.name}" berhasil diperbarui`,
          data: updated
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        branchId: t.Optional(t.String()),
        code: t.Optional(t.String()),
        name: t.Optional(t.String()),
        isDefault: t.Optional(t.Boolean()),
        isActive: t.Optional(t.Boolean())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Perbarui Lokasi Penyimpanan Inventori"
      }
    }
  );
