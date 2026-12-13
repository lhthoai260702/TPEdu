import { NextResponse } from "next/server";
import { hashPassword, verifyPassword } from "@/lib/password-hash";
import { getDb } from "@/lib/db";
import { getCurrentUser, invalidateUserSessions, type UserRole } from "@/lib/auth";
import { encryptPasswordForVault } from "@/lib/password-vault";

export async function PATCH(request: Request) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: "Vui lòng đăng nhập lại." }, { status: 401 });
    }

    const body = await request.json();
    const hasName = typeof body.name === "string";
    const hasPasswordChange =
      typeof body.newPassword === "string" || typeof body.currentPassword === "string";

    if (!hasName && !hasPasswordChange) {
      return NextResponse.json(
        { error: "Không có thông tin nào cần cập nhật." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const userRow = await db.get<{
      id: number;
      name: string;
      email: string;
      password_hash: string;
      role: UserRole;
    }>("SELECT id, name, email, password_hash, role FROM users WHERE id = ?", currentUser.id);

    if (!userRow) {
      return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
    }

    let updatedName = userRow.name;

    if (hasName) {
      if (userRow.role === "student") {
        return NextResponse.json(
          { error: "Học sinh không có quyền tự đổi họ và tên. Vui lòng liên hệ Quản trị viên." },
          { status: 403 }
        );
      }
      const trimmedName = body.name.trim();
      if (!trimmedName) {
        return NextResponse.json(
          { error: "Họ và tên không được để trống." },
          { status: 400 }
        );
      }
      if (trimmedName.length > 100) {
        return NextResponse.json(
          { error: "Họ và tên không được vượt quá 100 ký tự." },
          { status: 400 }
        );
      }
      updatedName = trimmedName;
    }

    let newPasswordHash: string | null = null;
    let newPasswordEncrypted: string | null = null;
    if (hasPasswordChange) {
      const currentPassword = String(body.currentPassword || "");
      const newPassword = String(body.newPassword || "");

      if (!currentPassword) {
        return NextResponse.json(
          { error: "Vui lòng nhập mật khẩu hiện tại." },
          { status: 400 }
        );
      }

      if (!(await verifyPassword(currentPassword, userRow.password_hash))) {
        return NextResponse.json(
          { error: "Mật khẩu hiện tại không chính xác." },
          { status: 400 }
        );
      }

      if (newPassword.length < 6) {
        return NextResponse.json(
          { error: "Mật khẩu mới phải có tối thiểu 6 ký tự." },
          { status: 400 }
        );
      }

      newPasswordHash = await hashPassword(newPassword);
      newPasswordEncrypted = encryptPasswordForVault(newPassword);
    }

    if (hasName && newPasswordHash) {
      await db.run(
        "UPDATE users SET name = ?, password_hash = ?, password_encrypted = ? WHERE id = ?",
        updatedName,
        newPasswordHash,
        newPasswordEncrypted,
        userRow.id
      );
    } else if (hasName) {
      await db.run("UPDATE users SET name = ? WHERE id = ?", updatedName, userRow.id);
    } else if (newPasswordHash) {
      await db.run(
        "UPDATE users SET password_hash = ?, password_encrypted = ? WHERE id = ?",
        newPasswordHash,
        newPasswordEncrypted,
        userRow.id
      );
    }

    if (newPasswordHash) {
      await invalidateUserSessions(userRow.id, true);
    }

    // Keep student roster name synced when a student updates their name
    if (hasName && userRow.role === "student") {
      await db.run("UPDATE students SET full_name = ? WHERE user_id = ?", updatedName, userRow.id);
    }

    return NextResponse.json({
      user: {
        id: userRow.id,
        name: updatedName,
        email: userRow.email,
        role: userRow.role,
      },
      message: hasPasswordChange && !hasName
        ? "Đổi mật khẩu thành công!"
        : "Cập nhật thông tin thành công!",
    });
  } catch (err) {
    console.error("Update profile error:", err);
    return NextResponse.json(
      { error: "Lỗi hệ thống khi cập nhật thông tin." },
      { status: 500 }
    );
  }
}
