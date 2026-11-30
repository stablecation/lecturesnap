import "@/App.css";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Show, SignIn, SignUp } from "@clerk/react";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import { Toaster } from "@/components/ui/sonner";
import AppShell from "@/components/AppShell";
import Landing from "@/pages/Landing";
import Dashboard from "@/pages/Dashboard";
import LecturePage from "@/pages/LecturePage";
import ExtensionPage from "@/pages/ExtensionPage";
import AuthLayout from "@/pages/AuthLayout";
import AdminPage from "@/pages/AdminPage";
import { useMe } from "@/lib/api";

const Protected = ({ children }) => (
  <>
    <Show when="signed-in"><AppShell>{children}</AppShell></Show>
    <Show when="signed-out"><Navigate to="/sign-in" replace /></Show>
  </>
);

const AdminOnly = ({ children }) => {
  const me = useMe();
  if (!me) return null;
  return me.role === "admin" ? children : <Navigate to="/" replace />;
};

function App() {
  return (
    <div className="App grain">
      <BrowserRouter>
        <ClerkAuthProvider>
          <Toaster theme="dark" position="bottom-right" richColors />
          <Routes>
            <Route path="/sign-in/*" element={<AuthLayout><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp /></AuthLayout>} />
            <Route path="/sign-up/*" element={<AuthLayout><SignUp routing="path" path="/sign-up" signInUrl="/sign-in" /></AuthLayout>} />
            <Route path="/" element={<>
              <Show when="signed-in"><AppShell><Dashboard /></AppShell></Show>
              <Show when="signed-out"><Landing /></Show>
            </>} />
            <Route path="/lecture/:id" element={<Protected><LecturePage /></Protected>} />
            <Route path="/extension" element={<Protected><ExtensionPage /></Protected>} />
            <Route path="/admin" element={<Protected><AdminOnly><AdminPage /></AdminOnly></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ClerkAuthProvider>
      </BrowserRouter>
    </div>
  );
}

export default App;
