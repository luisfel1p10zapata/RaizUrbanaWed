import {
    LayoutDashboard,
    Package,
    Tags,
    Truck,
    Warehouse,
    Factory,
    Users,
    UserCog,
    Shield,
    TrendingUp,
    Receipt,
    Layers,
    Archive,
    RotateCcw,
} from 'lucide-react';

const navigationConfig = [
    {
        title: 'Principal',
        items: [
            {
                label: 'Dashboard',
                path: '/dashboard',
                icon: LayoutDashboard,
                permiso: 'Dashboard',
            },
        ],
    },
    {
        title: 'Configuración',
        items: [
            {
                label: 'Roles',
                path: '/administracion/roles',
                icon: Shield,
                permiso: 'Roles',
            },
        ],
    },
    {
        title: 'Usuarios',
        items: [
            {
                label: 'Usuarios',
                path: '/administracion/usuarios',
                icon: Users,
                permiso: 'Usuarios',
            },
        ],
    },
    {
        title: 'Control de existencias',
        items: [
            {
                label: 'Categoría',
                path: '/categorias',
                icon: Tags,
                permiso: 'Categoria',
            },
            {
                label: 'Subcategoría',
                path: '/subcategorias',
                icon: Layers,
                permiso: 'SubCategoria',
            },
            {
                label: 'Insumos',
                path: '/inventario/insumos',
                icon: Warehouse,
                permiso: 'Insumos',
            },
            {
                label: 'Categorías de insumos',
                path: '/inventario/categoria-insumos',
                icon: Tags,
                permiso: 'Insumos',
            },
            {
                label: 'Productos',
                path: '/productos',
                icon: Package,
                permiso: 'Productos',
            },
            {
                label: 'Bajas Insumos',
                path: '/inventario/bajas-insumos',
                icon: Archive,
                permiso: 'Bajas Insumos',
            },
        ],
    },
    {
        title: 'Compras',
        items: [
            {
                label: 'Proveedores',
                path: '/proveedores',
                icon: Truck,
                permiso: 'Proveedores',
            },
            {
                label: 'Compras',
                path: '/compras',
                icon: Receipt,
                permiso: 'Compras',
            },
        ],
    },
    {
        title: 'Producción',
        items: [
            {
                label: 'Orden de producción',
                path: '/procesos/produccion',
                icon: Factory,
                permiso: 'Orden de Produccion',
            },
            {
                label: 'Empleados',
                path: '/administracion/empleados',
                icon: UserCog,
                permiso: 'Empleados',
            },
        ],
    },
    {
        title: 'Ventas',
        items: [
            {
                label: 'Ventas',
                path: '/ventas',
                icon: TrendingUp,
                permiso: 'Ventas',
            },
            {
                label: 'Clientes',
                path: '/administracion/clientes',
                icon: Users,
                permiso: 'Clientes',
            },
            {
                label: 'Devoluciones',
                path: '/devoluciones',
                icon: RotateCcw,
                permiso: 'Devoluciones',
            },
        ],
    },
];

export default navigationConfig;