import Link from "next/link";
import { Form } from "@/components/form";
import { registerCompany } from "../../actions/auth";

export default function RegisterPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8">
      <h1 className="mb-1 text-2xl font-bold">Crea la cuenta de tu empresa</h1>
      <p className="mb-6 text-slate-600">14 días de prueba gratis. Sin tarjeta.</p>
      <div className="card">
        <Form action={registerCompany} submit="Crear cuenta" submitClassName="btn btn-primary w-full">
          <div>
            <label className="label" htmlFor="company">Nombre de la empresa</label>
            <input id="company" name="company" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="name">Tu nombre</label>
            <input id="name" name="name" autoComplete="name" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="email">Correo</label>
            <input id="email" name="email" type="email" autoComplete="email" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="password">Contraseña (mínimo 8 caracteres)</label>
            <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required className="input" />
          </div>
        </Form>
      </div>
      <p className="mt-4 text-center text-sm text-slate-600">
        ¿Ya tienes cuenta? <Link href="/login" className="font-semibold text-indigo-600">Inicia sesión</Link>
      </p>
    </main>
  );
}
