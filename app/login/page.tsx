import type { Metadata } from "next";

import { LoginForm } from "@/components/auth/login-form";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "로그인 · 마늘 모니터링 시스템" };

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl font-semibold">마늘 모니터링 시스템</CardTitle>
          <CardDescription>회사 계정으로 로그인하세요.</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
        </CardContent>
        <CardFooter className="justify-center text-center text-sm text-muted-foreground">
          계정은 대표가 만들어 드립니다. 비밀번호를 잊었다면 대표에게 재설정을 요청하세요.
        </CardFooter>
      </Card>
    </main>
  );
}
