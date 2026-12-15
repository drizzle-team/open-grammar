/* Adds the table option TABLESPACE name COMPRESSED, with the new unreserved keyword COMPRESSED. */
%keyword compressed COMPRESSED unreserved bare-label
%%
OptTableSpace: TABLESPACE name COMPRESSED ;
