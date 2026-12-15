/* TRANSIENT as an expression conflicts with TRANSIENT as a column name, because the keyword is unreserved. */
%keyword transient TRANSIENT unreserved bare-label
%%
a_expr: TRANSIENT ;
