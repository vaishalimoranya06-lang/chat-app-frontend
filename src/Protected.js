import { useEffect, useState } from "react";
import { Navigate, useLocation, Outlet } from "react-router-dom";
import useUserStore from "./store/useUserStore";
import { checkUserAuth } from "./services/user.services";

export const ProtectedRoute = () => {
    const location = useLocation();
    const { isAuthenticated, setUser, clearUser } = useUserStore();
    const [isChecking, setIsChecking] = useState(!isAuthenticated);

    useEffect(() => {
        let isMounted = true;

        const verifyAuth = async () => {
            if (!isAuthenticated) {
                setIsChecking(true);
            }

            try {
                const result = await checkUserAuth();
                console.log("result", result);

                const user = result?.user ?? null;
                const authenticated = Boolean(result?.isAuthenticated ?? user);

                if (!isMounted) return;

                if (authenticated && user) {
                    setUser(user);
                } else {
                    clearUser();
                }
            } catch (error) {
                console.error("Auth check failed:", error);
                if (isMounted) {
                    clearUser();
                }
            } finally {
                if (isMounted) {
                    setIsChecking(false);
                }
            }
        };

        verifyAuth();

        return () => {
            isMounted = false;
        };
        // Intentionally runs once per mount: re-checking whenever `isAuthenticated` flips would loop.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [setUser, clearUser]);

    if (isChecking) {
        return <div>Loading...</div>;
    }

    if (!isAuthenticated) {
        return <Navigate to="/user-login" state={{ from: location }} replace />;
    }

    return <Outlet />;
};

export const PublicRoute = () => {
    const isAuthenticated = useUserStore((state) => state.isAuthenticated);

    if (isAuthenticated) {
        return <Navigate to="/" replace />;
    }

    return <Outlet />;
};