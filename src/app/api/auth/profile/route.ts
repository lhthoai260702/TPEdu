import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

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

    const db = getDb();
    const userRow = db
      .prepare("SELECT id, name, email, password_hash, role FROM users WHERE id = ?")
      .get(currentUser.id) as
      | {
          id: number;
          name: string;
          email: string;
          password_hash: string;
          role: "admin" | "teacher" | "student";
        }
      | undefined;

    if (!userRow) {
      return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
    }

    let updatedName = userRow.name;

    if (hasName) {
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
    if (hasPasswordChange) {
      const currentPassword = String(body.currentPassword || "");
      const newPassword = String(body.newPassword || "");

      if (!currentPassword) {
        return NextResponse.json(
          { error: "Vui lòng nhập mật khẩu hiện tại." },
          { status: 400 }
        );
      }

      if (!bcrypt.compareSync(currentPassword, userRow.password_hash)) {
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

      newPasswordHash = bcrypt.hashSync(newPassword, 10);
    }

    if (hasName && newPasswordHash) {
      db.prepare("UPDATE users SET name = ?, password_hash = ? WHERE id = ?").run(
        updatedName,
        newPasswordHash,
        userRow.id
      );
    } else if (hasName) {
      db.prepare("UPDATE users SET name = ? WHERE id = ?").run(updatedName, userRow.id);
    } else if (newPasswordHash) {
      db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
        newPasswordHash,
        userRow.id
      );
    }

    // Keep student roster name synced when a student updates their name
    if (hasName && userRow.role === "student") {
      db.prepare("UPDATE students SET full_name = ? WHERE user_id = ?").run(
        updatedName,
        userRow.id
      );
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
