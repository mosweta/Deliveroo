import {
  LayoutDashboard, Truck, Users, Map, BarChart3, Bell, Settings,
  Home, Plus, Package, Navigation, User, LifeBuoy, LogOut,
} from "lucide-react";

export const NAV_CONFIG = {
  admin: [
    { id: "dashboard",     label: "Dashboard",     path: "/admin",               icon: LayoutDashboard },
    { id: "orders",        label: "Orders",        path: "/admin/orders",        icon: Truck },
    { id: "users",         label: "Users",         path: "/admin/users",         icon: Users },
    { id: "drivers",       label: "Drivers",       path: "/admin/drivers",       icon: Map },
    { id: "analytics",     label: "Analytics",     path: "/admin/analytics",     icon: BarChart3 },
    { id: "notifications", label: "Notifications", path: "/admin/notifications", icon: Bell },
    { id: "settings",      label: "Settings",      path: "/admin/settings",      icon: Settings },
  ],
  customer: [
    { id: "dashboard",   label: "Dashboard",    path: "/customer",         icon: Home },
    { id: "createorder", label: "Create Order", path: "/customer/create",  icon: Plus },
    { id: "myorders",    label: "My Orders",    path: "/customer/myorders",           icon: Package },
    { id: "trackparcel", label: "Track Parcel", path: "/customer/track",   icon: Navigation },
    { id: "support",     label: "FAQ",      path: "/customer/support", icon: LifeBuoy },
    { id: "settings",      label: "Settings",      path: "/customer/profile",      icon: Settings },
  ],
  driver: [
    { id: "dashboard",     label: "Deliveries", path: "/rider",               icon: Truck },
    { id: "map",           label: "Live Map",   path: "/rider/map",           icon: Map },
    { id: "notifications", label: "Alerts",     path: "/rider/notifications", icon: Bell },
    { id: "profile",       label: "Profile",    path: "/rider/profile",       icon: User },
  ],
};