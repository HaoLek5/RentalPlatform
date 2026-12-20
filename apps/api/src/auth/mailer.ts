import { Injectable, Logger } from "@nestjs/common";
import { createTransport } from "nodemailer";
import { production, webOrigin } from "./config";

@Injectable()
export class Mailer {
  private transport = createTransport({
    host: process.env.SMTP_HOST ?? "127.0.0.1",
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === "true",
    requireTLS: production && process.env.SMTP_SECURE !== "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
    connectionTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  viewing(
    email: string,
    subject: string,
    message: string,
    owner: boolean,
    id: string,
  ) {
    return this.transport.sendMail({
      from: process.env.MAIL_FROM ?? "Nhà thuê <noreply@rental.test>",
      to: { name: "", address: email },
      subject,
      messageId: "<viewing-" + id + "@rental.test>",
      text: [
        subject,
        message,
        "Mở lịch để xem trạng thái mới nhất.",
        webOrigin + (owner ? "/appointments" : "/my-viewings"),
      ].join("\n\n"),
    });
  }
  invite(email: string, token: string) {
    return this.transport.sendMail({
      from: process.env.MAIL_FROM ?? "Nhà thuê <noreply@rental.test>",
      to: { name: "", address: email },
      subject: "Xác nhận thông tin cư trú",
      text: [
        "Đăng nhập bằng email nhận thư rồi mở liên kết để kiểm tra thông tin cư trú.",
        webOrigin + "/tenancy#token=" + token,
        "Liên kết dùng một lần trong 72 giờ. Nếu nhận nhầm, hãy bỏ qua thư này.",
      ].join("\n\n"),
    });
  }
  send(email: string, token: string, reset: boolean) {
    const subject = reset ? "Đặt lại mật khẩu" : "Xác minh email";
    const url =
      webOrigin +
      (reset ? "/reset-password" : "/verify-email") +
      "#token=" +
      token;
    // The public response is independent of SMTP delivery and account existence.
    void this.transport
      .sendMail({
        from: process.env.MAIL_FROM ?? "Nhà thuê <noreply@rental.test>",
        to: { name: "", address: email },
        subject,
        text: [
          subject + " cho tài khoản Nhà thuê",
          url,
          "Liên kết có hiệu lực trong " + (reset ? "15 phút." : "24 giờ."),
          "Nếu bạn không yêu cầu, hãy bỏ qua thư này.",
        ].join("\n\n"),
      })
      .catch(() =>
        Logger.error(
          "SMTP delivery failed. Check mail settings before resending.",
          "Mailer",
        ),
      );
  }
}
