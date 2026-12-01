---- MODULE HostShutdown ----
EXTENDS Integers
VARIABLES requested, service, drains, receipt, code
vars == <<requested, service, drains, receipt, code>>

Init == /\ requested = FALSE /\ service = "starting"
        /\ drains = 0 /\ receipt = "pending" /\ code = -1

Request == /\ ~requested /\ requested' = TRUE
           /\ UNCHANGED <<service, drains, receipt, code>>
Again == /\ requested /\ UNCHANGED vars
Ready == /\ service = "starting" /\ service' = "ready"
         /\ UNCHANGED <<requested, drains, receipt, code>>
StartupFailure == /\ service = "starting" /\ service' = "failed"
                  /\ UNCHANGED <<requested, drains, receipt, code>>
BeginDrain == /\ requested /\ service = "ready" /\ drains = 0
              /\ drains' = drains + 1 /\ UNCHANGED <<requested, service, receipt, code>>
Finish(result) == /\ drains = 1 /\ receipt = "pending"
                  /\ receipt' = result /\ UNCHANGED <<requested, service, drains, code>>
Report == /\ requested /\ code = -1
          /\ (service = "failed" \/ receipt # "pending")
          /\ code' = IF receipt = "saved" THEN 0 ELSE 2
          /\ UNCHANGED <<requested, service, drains, receipt>>
ReportFailure == /\ requested /\ code = -1
                 /\ (service = "failed" \/ receipt # "pending")
                 /\ code' = 2 /\ UNCHANGED <<requested, service, drains, receipt>>

Next == Request \/ Again \/ Ready \/ StartupFailure \/ BeginDrain
        \/ Finish("saved") \/ Finish("unknown") \/ Report \/ ReportFailure
Spec == Init /\ [][Next]_vars
SingleDrain == drains \in 0..1
SuccessHasReceipt == code = 0 => (drains = 1 /\ receipt = "saved" /\ service = "ready")
SettledOnlyAfterClose == code # -1 => (requested /\ (service = "failed" \/ receipt # "pending"))
====
