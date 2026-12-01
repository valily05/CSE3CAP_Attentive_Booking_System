-- Populate the public Attentive branch addresses used on urgent booking passes.
-- Keep any address that an admin has already saved in this database.
UPDATE location
SET address = 'Jl. Teratai IV No.4, RT.3/RW.2, Tj. Barat, Kec. Jagakarsa, Kota Jakarta Selatan, DKI Jakarta 12530'
WHERE id = 'jakarta' AND COALESCE(address, '') = '';

UPDATE location
SET address = 'Delrey BizTown BSD Unit B8-9 Lt 2, Jl. Lkr. Botanika Utara, Lengkong Kulon, Kec. Pagedangan, Kabupaten Tangerang, Banten 15531'
WHERE id = 'bsd' AND COALESCE(address, '') = '';

UPDATE location
SET address = 'Grand Arumba B17, Jl. Grand Arumba, Blok B No.17, Tunggulwulung, Kota Malang 65143'
WHERE id = 'malang' AND COALESCE(address, '') = '';
