import Link from "next/link";
import { Form } from "@/components/form";
import { login } from "../../actions/auth";

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8">
      <h1 className="mb-1 text-2xl font-bold">Marcación</h1>
      <p className="mb-6 text-slate-600">Inicia sesión para continuar</p>
      <div className="card">
        <Form action={login} submit="Entrar" submitClassName="btn btn-primary w-full">
          <div>
            <label className="label" htmlFor="email">Correo</label>
            <input id="email" name="email" type="email" autoComplete="email" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="password">Contraseña</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required className="input" />
          </div>
        </Form>
      </div>
      <p className="mt-4 text-center text-sm text-slate-600">
        ¿Tu empresa aún no tiene cuenta?{" "}
        <Link href="/registro" className="font-semibold text-indigo-600">Pruébalo gratis 14 días</Link>
      </p>
    </main>
  );
}
