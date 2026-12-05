/// <reference lib="deno.ns" />
import { createClient, type User } from "npm:@supabase/supabase-js@2";

const args = new Set(Deno.args);
if ([...args].some((arg) => !["--remote", "--reset-passwords"].includes(arg))) {
  throw new Error(
    "Usage: deno run -A scripts/seed-users.ts [--remote] [--reset-passwords]",
  );
}
let url = Deno.env.get("SUPABASE_URL");
let key = Deno.env.get("SUPABASE_SECRET_KEY") ??
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!args.has("--remote")) {
  const result = await new Deno.Command("supabase", {
    args: ["status", "-o", "json"],
    stdout: "piped",
    stderr: "piped",
  }).output();
  if (!result.success) throw new Error("Local Supabase stack is unavailable");
  const status = JSON.parse(new TextDecoder().decode(result.stdout));
  // Always target local, even when remote environment variables are present.
  url = status.API_URL;
  key = status.SERVICE_ROLE_KEY ?? status.SECRET_KEY;
}
if (!url || !key) {
  throw new Error(
    "SUPABASE_URL and SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY are required",
  );
}
const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const file = ".test-logins.local.md";
let previous = "";
try {
  previous = await Deno.readTextFile(file);
} catch (e) {
  if (!(e instanceof Deno.errors.NotFound)) throw e;
}
const oldPasswords = new Map<string, string>();
for (const line of previous.split("\n")) {
  const columns = line.split("|").map((x) => x.trim());
  if (columns.length >= 6 && columns[2]?.endsWith("@instasupply.test")) {
    oldPasswords.set(columns[2], columns[3]);
  }
}
const users = [
  [
    "customer",
    "customer1@instasupply.test",
    "15555550101",
    "123456",
    "Maya Chen",
  ],
  [
    "customer",
    "customer2@instasupply.test",
    "15555550102",
    "234567",
    "Liam Patel",
  ],
  ["driver", "driver1@instasupply.test", "15555550201", "345678", "Sam Rivera"],
  ["driver", "driver2@instasupply.test", "15555550202", "456789", "Jordan Lee"],
];
let existing: User[] = [];
for (let page = 1;; page++) {
  const { data, error } = await client.auth.admin.listUsers({
    page,
    perPage: 1000,
  });
  if (error) throw new Error("Could not list test users");
  existing = existing.concat(data.users);
  if (data.users.length < 1000) break;
}
const rows = new Map<string, string>();
for (const [role, email, phone, otp] of users) {
  const old = oldPasswords.get(email);
  if (old) {
    rows.set(email, `| ${role} | ${email} | ${old} | +${phone} | ${otp} |`);
  }
}
async function save(
  email: string,
  role: string,
  phone: string,
  otp: string,
  password: string,
) {
  rows.set(email, `| ${role} | ${email} | ${password} | +${phone} | ${otp} |`);
  const ordered = users.map((entry) => rows.get(entry[1])).filter(Boolean);
  await Deno.writeTextFile(
    file,
    `| Role | Email | Password | Phone | OTP |\n|---|---|---|---|---|\n${
      ordered.join("\n")
    }\n`,
    { mode: 0o600 },
  );
  await Deno.chmod(file, 0o600);
}
for (const [role, email, phone, otp, fullName] of users) {
  let user = existing.find((u) => u.email?.toLowerCase() === email);
  let password = oldPasswords.get(email) ??
    "(existing password unknown; use --reset-passwords)";
  if (!user || args.has("--reset-passwords")) {
    password = Deno.env.get("TEST_USER_PASSWORD") ||
      `A1!${crypto.randomUUID().replaceAll("-", "")}`;
    if (password.length < 14 || /[|\n\r]/.test(password)) {
      throw new Error(
        "TEST_USER_PASSWORD must be at least 14 characters and contain no pipes or newlines",
      );
    }
  }
  if (!user) {
    const created = await client.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      phone,
      phone_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (created.error || !created.data.user) {
      throw new Error(`Failed to create ${email}`);
    }
    user = created.data.user;
  } else {
    if (
      user.phone?.replace(/^\+/, "") !== phone || !user.phone_confirmed_at ||
      !user.email_confirmed_at
    ) {
      throw new Error(
        `Existing ${email} is not confirmed with the expected phone; refusing to alter credentials`,
      );
    }
  }
  if (existing.some((u) => u.id === user.id) && args.has("--reset-passwords")) {
    const { error } = await client.rpc("srv_reset_test_user_password", {
      p_user: user.id,
      p_password: password,
    });
    if (error) throw new Error(`Failed to reset ${email}`);
  }
  await save(email, role, phone, otp, password);
  const checked = await client.auth.admin.getUserById(user.id);
  if (
    checked.error || checked.data.user?.phone?.replace(/^\+/, "") !== phone ||
    !checked.data.user.phone_confirmed_at ||
    !checked.data.user.email_confirmed_at
  ) {
    throw new Error(
      `Existing ${email} is not confirmed with the expected phone; refusing to alter credentials`,
    );
  }
  const updated = await client.from("profiles").update({
    role,
    full_name: fullName,
  }).eq(
    "id",
    user.id,
  ).select("id").single();
  if (updated.error) throw new Error(`Failed to set role for ${email}`);
  if (role === "driver") {
    const { error } = await client.from("driver_state").upsert({
      driver_id: user.id,
      is_online: true,
      vehicle_label: "Ford Transit · CDL 482",
    });
    if (error) throw new Error(`Failed to set driver state for ${email}`);
  }
}
console.log(`Seeded ${users.length} accounts; credentials saved in ${file}`);
