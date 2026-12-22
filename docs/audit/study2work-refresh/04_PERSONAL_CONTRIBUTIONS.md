# 04 — Đóng góp của Đào Văn Hùng

Ngày 21/12/2026. Mã evidence tại [01_SOURCE_AUDIT](01_SOURCE_AUDIT.md). Tác giả tự xác nhận đảm nhiệm Tech Lead, Fullstack Engineer, System Designer, end-to-end ownership và trực tiếp tham gia triển khai/vận hành Study, Work, AI (U01). Phạm vi này gồm đóng góp phối hợp nhóm; không suy ra cá nhân viết toàn bộ source.

## Ma trận trách nhiệm

| Phạm vi | Công việc và mô tả dự kiến | Evidence | Attribution |
|---|---|---|---|
| Business Analysis | Tôi khởi xướng ý tưởng, phân tích nhu cầu học và việc làm, thiết kế hành trình và actor. | U01, S01, S44 | mixed |
| System Design | Tôi thiết kế phân chia domain, use case, API DD, sơ đồ và screen contracts. | U01, S01, S05–S07, S27, 04135b8d, 55ffb243, 6f3ccff0 | mixed |
| Fullstack Engineering | Tôi trực tiếp xây dựng và tích hợp Study Web/API, đồng thời tham gia phần Work; tổ chức code theo boundary và nghiệp vụ. | c32cd98c, 853e8be7, 79607d23 (author Dao Van Hung đã đối chiếu); S02–S04, S12–S15, U01 | mixed |
| Database Engineering | Tôi thiết kế mô hình dữ liệu, tham gia schema, migration và kiểm soát transaction học tập. | U01, S09–S11, S13, S35, 853e8be7 | mixed |
| AI Integration | Tôi tham gia tích hợp Sowi/Ollama và đóng gói AI service; luồng code execution còn cần kiểm chứng triển khai. | U01, S17–S19, 88207d5e | mixed |
| Quality Assurance | Tôi tổ chức thiết kế UTC, đối chiếu UTR, rà soát giao diện/API, phân tích lỗi và kiểm tra hồi quy. | U01, S20–S23, S36 | mixed, report evidence theo đợt |
| DevOps & Operations | Tôi trực tiếp triển khai, đóng gói, cấu hình và vận hành các thành phần Study2Work; bằng chứng public đã có Study Web và gói Study. | U01, S24/S25/S50, 62959303, 88207d5e, R01/R02 | mixed; Work/AI live unverified |
| Technical Leadership | Tôi chịu trách nhiệm xuyên suốt từ concept, design tới QA và deployment, phối hợp và rà soát công việc nhóm. | U01, S28/S45, Git contributions | user-attested + source deliverables |

Các chức năng BA/QA/DevOps trên là vai trò trong dự án, không phải chức danh tuyển dụng độc lập. Các kết quả nhóm dùng cách viết “hệ thống/nhóm triển khai”, phần cá nhân có căn cứ dùng “tôi”.

## Commit cá nhân đã xác nhận alias

D có 232 commit nonmerge tác giả thuộc cùng một email với 5 alias tên; M có 188. Không công khai email. Git author khớp nhóm alias Đào Văn Hùng, nhưng không là chứng minh độc lập về số giờ hay ownership tất cả file. Dưới đây là các commit có author thuộc nhóm alias đã đối chiếu, reachable từ D. Sử dụng link /commit/<SHA> hoặc ref đầy đủ khi đưa vào evidence.

| Commit | Nội dung theo subject và đối chiếu source |
|---|---|
| c32cd98c | Scaffold Angular Study client và frontend rules, S02/S03 |
| 04135b8d | Use case diagram toàn hệ thống, S01 |
| 55ffb243 | Publish source-aligned DD API, S05 |
| 6f3ccff0 | Publish screen DD Study, S06 |
| 853e8be7 | Hoàn tất course theo learning progress, S09 |
| 88207d5e | AI readiness và production image, S17/S31 |
| 62959303 | Đóng gói production Docker stack Study, S24/S25 |
| 79607d23 | Redesign Work Web, S14/S38 |

Full SHA đã xác minh với git show -s:

- c32cd98c25f4c5d546e9af0184d8e19aff19a4e2
- 04135b8d13a3ed8224e8d6017003006595a46f42
- 55ffb243c5f40c88faa5d8559fc5cfb0bdd12f32
- 6f3ccff0f8002d2b3517cb987becf372cb43cf11
- 853e8be7e546a8fdce20af266fea8307f399acc8
- 88207d5ebeaa94e33707b7650ce205b02bb7b48f
- 62959303651ac6540fe161124b158789a4fa22ad
- 79607d234cdd261c49269bb33224747b2043ea38

Worklog cá nhân S54 có các task tạo project/cấu trúc từ tháng 6, UML, kiến trúc Web/Mobile, module design, Basic Design, sequence/API và Work Server. Đây là bằng chứng quản lý công việc tự ghi nhận, đối chiếu cùng commit và source, không dùng thời gian task làm benchmark. Không dựa vào số commit để quảng cáo x% đóng góp. PR attribution, từng tác giả BD, từng màn hình, review và bug closure chưa có registry đủ tin cậy. Phạm vi API #1–8/#48–103 đã được owner xác nhận trước đây; đây là scope cá nhân lịch sử, không tự động biến thành 64 API đã thực thi và kiểm thử riêng. Có collaborator commits trong lịch sử, cần giữ giới hạn attribution.
