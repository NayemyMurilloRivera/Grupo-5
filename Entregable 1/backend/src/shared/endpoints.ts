export const endpoints = [
  {
    "metodo": "POST",
    "ruta": "/auth/login",
    "module": "seguridad",
    "owner": "Nayemy",
    "handler": "login",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/auth/me",
    "module": "seguridad",
    "owner": "Nayemy",
    "handler": "getMe",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/roles",
    "module": "seguridad",
    "owner": "Nayemy",
    "handler": "listRoles",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/permisos",
    "module": "seguridad",
    "owner": "Nayemy",
    "handler": "listPermissions",
    "status": "implemented"
  },
  {
    "metodo": "POST",
    "ruta": "/usuarios",
    "module": "seguridad",
    "owner": "Nayemy",
    "handler": "createUser",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/usuarios",
    "module": "seguridad",
    "owner": "Nayemy",
    "handler": "listUsers",
    "status": "implemented"
  },
  {
    "metodo": "PATCH",
    "ruta": "/usuarios/:id",
    "module": "seguridad",
    "owner": "Nayemy",
    "handler": "updateUser",
    "status": "implemented"
  },
  {
    "metodo": "PUT",
    "ruta": "/roles/:id/permisos",
    "module": "seguridad",
    "owner": "Nayemy",
    "handler": "replaceRolePermissions",
    "status": "implemented"
  },
  {
    "metodo": "POST",
    "ruta": "/pacientes",
    "module": "pacientes",
    "owner": "Erick",
    "handler": "createPatient",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/pacientes",
    "module": "pacientes",
    "owner": "Erick",
    "handler": "listPatients",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/pacientes/:id",
    "module": "pacientes",
    "owner": "Erick",
    "handler": "getPatient",
    "status": "implemented"
  },
  {
    "metodo": "PATCH",
    "ruta": "/pacientes/:id",
    "module": "pacientes",
    "owner": "Erick",
    "handler": "updatePatient",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/pacientes/:id/historia",
    "module": "pacientes",
    "owner": "Erick",
    "handler": "getHistory",
    "status": "implemented"
  },
  {
    "metodo": "POST",
    "ruta": "/pacientes/:id/antecedentes",
    "module": "pacientes",
    "owner": "Erick",
    "handler": "createAntecedent",
    "status": "implemented"
  },
  {
    "metodo": "PATCH",
    "ruta": "/historias/:id/cuestionario",
    "module": "pacientes",
    "owner": "Erick",
    "handler": "updateQuestionnaire",
    "status": "implemented"
  },
  {
    "metodo": "DELETE",
    "ruta": "/pacientes/:id/contactos/:contactoId",
    "module": "pacientes",
    "owner": "Erick",
    "handler": "deleteContact",
    "status": "implemented"
  },
  {
    "metodo": "POST",
    "ruta": "/empleados",
    "module": "personal",
    "owner": "Josenrique",
    "handler": "createEmployee",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/empleados",
    "module": "personal",
    "owner": "Josenrique",
    "handler": "listEmployees",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/empleados/:id",
    "module": "personal",
    "owner": "Josenrique",
    "handler": "getEmployee",
    "status": "implemented"
  },
  {
    "metodo": "PATCH",
    "ruta": "/empleados/:id",
    "module": "personal",
    "owner": "Josenrique",
    "handler": "updateEmployee",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/odontologos",
    "module": "personal",
    "owner": "Josenrique",
    "handler": "listDentists",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/tratamientos",
    "module": "personal",
    "owner": "Josenrique",
    "handler": "listTreatments",
    "status": "implemented"
  },
  {
    "metodo": "POST",
    "ruta": "/tratamientos",
    "module": "personal",
    "owner": "Josenrique",
    "handler": "createTreatment",
    "status": "implemented"
  },
  {
    "metodo": "PATCH",
    "ruta": "/tratamientos/:id",
    "module": "personal",
    "owner": "Josenrique",
    "handler": "updateTreatment",
    "status": "implemented"
  },
  {
    "metodo": "POST",
    "ruta": "/planes-tratamiento",
    "module": "planes",
    "owner": "Esaul",
    "handler": "createPlan",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/planes-tratamiento",
    "module": "planes",
    "owner": "Esaul",
    "handler": "listPlans",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/planes-tratamiento/:id",
    "module": "planes",
    "owner": "Esaul",
    "handler": "getPlan",
    "status": "implemented"
  },
  {
    "metodo": "PATCH",
    "ruta": "/planes-tratamiento/:id",
    "module": "planes",
    "owner": "Esaul",
    "handler": "updatePlan",
    "status": "implemented"
  },
  {
    "metodo": "POST",
    "ruta": "/planes-tratamiento/:id/presupuestos",
    "module": "planes",
    "owner": "Esaul",
    "handler": "createBudget",
    "status": "implemented"
  },
  {
    "metodo": "POST",
    "ruta": "/presupuestos/:id/aceptacion",
    "module": "planes",
    "owner": "Esaul",
    "handler": "acceptBudget",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/obligaciones/:id",
    "module": "planes",
    "owner": "Esaul",
    "handler": "getObligation",
    "status": "implemented"
  },
  {
    "metodo": "PATCH",
    "ruta": "/presupuestos/:id/revisor",
    "module": "planes",
    "owner": "Esaul",
    "handler": "updateReviewer",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/metodos-pago",
    "module": "pagos",
    "owner": "Rodrigo",
    "handler": "listPaymentMethods",
    "status": "implemented"
  },
  {
    "metodo": "POST",
    "ruta": "/metodos-pago",
    "module": "pagos",
    "owner": "Rodrigo",
    "handler": "createPaymentMethod",
    "status": "implemented"
  },
  {
    "metodo": "POST",
    "ruta": "/pagos",
    "module": "pagos",
    "owner": "Rodrigo",
    "handler": "createPayment",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/pagos/:id",
    "module": "pagos",
    "owner": "Rodrigo",
    "handler": "getPayment",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/pacientes/:id/estado-cuenta",
    "module": "pagos",
    "owner": "Rodrigo",
    "handler": "getAccount",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/pagos/:id/comprobante",
    "module": "pagos",
    "owner": "Rodrigo",
    "handler": "getReceipt",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/reportes/cuentas-por-cobrar",
    "module": "pagos",
    "owner": "Rodrigo",
    "handler": "getReceivablesReport",
    "status": "implemented"
  },
  {
    "metodo": "GET",
    "ruta": "/mi/estado-cuenta",
    "module": "pagos",
    "owner": "Rodrigo",
    "handler": "getMyAccount",
    "status": "implemented"
  }
] as const
