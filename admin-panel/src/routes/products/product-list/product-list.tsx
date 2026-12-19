import { Navigate } from "react-router-dom"

// The default Medusa catalog is a separate database. Popitry admins must
// manage the production Supabase catalog from the integrated control center.
export const ProductList = () => <Navigate to="/popitry#products" replace />
