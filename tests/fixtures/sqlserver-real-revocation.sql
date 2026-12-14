-- Run in the fresh disposable read-only gate database before sealing it.
IF DB_NAME() <> 'localapi_gate_ro'
  THROW 51010, 'Select the disposable read-only gate database', 1;
IF OBJECT_ID('dbo.workbench_sqlserver_gate') IS NULL
  OR OBJECT_ID('localapi_gate_rw.dbo.workbench_sqlserver_gate') IS NULL
  OR OBJECT_ID('dbo.workbench_sqlserver_revoke_gate') IS NOT NULL
  OR OBJECT_ID('dbo.workbench_sqlserver_revoke_filter') IS NOT NULL
  OR OBJECT_ID('dbo.workbench_sqlserver_revoke_policy') IS NOT NULL
  THROW 51011, 'Prepare the two fixtures first; refuse existing probe objects', 1;
CREATE TABLE dbo.workbench_sqlserver_revoke_gate (
  id int NOT NULL PRIMARY KEY,
  payload nvarchar(64) NOT NULL
);
INSERT INTO dbo.workbench_sqlserver_revoke_gate(id, payload)
SELECT id, payload FROM dbo.workbench_sqlserver_gate WHERE id=1;
GO
CREATE FUNCTION dbo.workbench_sqlserver_revoke_filter(@id int)
RETURNS TABLE AS RETURN
SELECT 1 AS allowed
FROM localapi_gate_rw.dbo.workbench_sqlserver_gate WITH (READCOMMITTEDLOCK)
WHERE id=@id;
GO
CREATE SECURITY POLICY dbo.workbench_sqlserver_revoke_policy
ADD FILTER PREDICATE dbo.workbench_sqlserver_revoke_filter(id)
ON dbo.workbench_sqlserver_revoke_gate
WITH (STATE=ON, SCHEMABINDING=OFF);
GO
