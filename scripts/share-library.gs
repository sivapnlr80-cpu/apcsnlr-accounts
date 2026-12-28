// Paste into a new project at script.google.com and run shareLibrary once (unshareLibrary undoes it).
const IDS = `
1l-mEdOfvnbN8jaf0O9dihUkijbt-GfXN
11CKscekZTV3e_J70FoFVSP1k6c_6-df5
10v401BSN7i7qHq_vpqGBh9IKY-Bhs8GD
136_9D7SvBByec8CDlQEJtL-wmu2lVSS9
10mqFG8qmQCZMWMNcxrDTMBLwC4TJ8A-4
1lad6jWQ_QdnH3fKSoQwRIZmzzM-QKOy8
114mWMp1c9t9qCp6CtfsI6mHR_MNBCUa5
1Z6NvPkVN1qJm4D8l0_JXj8bUouI_gmWt
1NuPy0pjvtUNGu59NFAJ52qynGb0RdU4r
1sGtusM6PX9BA4Cd0pR8DcugkeQMGU8c2
1oIai_TSe9_48Vd5LqoK_rbU56DfAjUKN
1xPgRLkCSroTNpD9DQJU-QE08IsRM-hKf
1nIG93qdknk7_Dueve7lLwxwk7PWGQgaG
1H7-x6hhg_uKpQ-Xvb0BMUXKVgDY7-ZRk
1SAbbknAPRy0jHxU3Dn8L9EgBNu-9pFvx
1MBO9lmrVpaopkRTOWhIHwBW74iXhx6fg
1D3dQ1WhUhnr3ndfq1MrkUOuTOeRqhJyT
1PWEm9Q-alWpA_ylO0IkDFCsGtb2HIGyX
1V9xpWTZtMTYZxyKktghawnLJaKaenZE2
1cEglOQf4sFoKNe6IPW79ARK_yKHG1YQu
15_YMp_lWN1Pq-5BvlLhs4uziXGGteCv0
1PtuApIm_rNnts2ZfuS1mbVxuPRgp7j4d
1Y8MEdOfyFf9nAo2Oid2pkpg456CW3NPs
1v6bI8_ysIv85QbCLkUYCuD9cyztOOopj
1XOLVGLXkpynSCC9pTP2Llfr1wzY7E_cH
1rxfLBS3aMgA0VnywrQIu7X6GYbSSkVX7
1kP_ULmV_chg2JTleJThsRtCoIbypicWT
1-3Ga5x1H4DFyw6RiXu7PMGv5MEsbq0nf
151T2jcnvkryG_-PuhdByehin39diYHxW
1Kq2zhrvFzMNA9iQMvlNjylkZ8_U9pMwI
1a_BUxf8zTDoZHxjEwPUR6wVaKUo77nNw
1yZVunGz6FQmbcWTpTfi944p5plJATqxk
11DrluIFgHYSMhMkw_w_qrGBUjD7qRsi0
1GooxxoXMcYU8QmdF-zi_Z4431QD1rxIa
1gfjuzPAeQv98q59ue_a1MWTiXpjGuJTc
10eSuRHelPuf30ZsS3MwA9aETMCJmCJU5
1UBZlmEk6ji9r-begbiyoVYqpUcZgeM9p
17cQeNUkKYpIpKSxU01KiWxuGRpuutN3I
1qIPbta_GbuQsLqIbDk0i5CU19JbByGjT
`.trim().split('\n');

const set_ = (access) => IDS.forEach((id) => {
  const file = DriveApp.getFileById(id);
  file.setSharing(access, DriveApp.Permission.VIEW);
  console.log(file.getName());
});

function shareLibrary() { set_(DriveApp.Access.ANYONE_WITH_LINK); }

function unshareLibrary() { set_(DriveApp.Access.PRIVATE); }
