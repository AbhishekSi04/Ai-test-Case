import React, { useMemo, useState } from 'react'
import {
  Box,
  Button,
  Flex,
  Grid,
  GridItem,
  Heading,
  HStack,
  IconButton,
  Input,
  Link,
  List,
  ListItem,
  Checkbox,
  Select,
  Spinner,
  Stack,
  Tag,
  Text,
  Textarea,
  useToast,
  Card,
  CardHeader,
  CardBody,
  CardFooter,
  Divider,
  Badge,
  Tooltip,
  useColorModeValue,
  useColorMode,
  Skeleton,
  SkeletonText,
  Stat,
  StatLabel,
  StatNumber,
  StatHelpText,
  Spacer,
} from '@chakra-ui/react'
import { DownloadIcon, SearchIcon, RepeatIcon, ArrowForwardIcon, ExternalLinkIcon, MoonIcon, SunIcon, InfoOutlineIcon } from '@chakra-ui/icons'
import axios from 'axios'

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:4000'

export default function App() {
  const toast = useToast();
  const [owner, setOwner] = useState('facebook')
  const [repo, setRepo] = useState('react')
  const [ref, setRef] = useState('main')
  const [loadingFiles, setLoadingFiles] = useState(false)
  const [files, setFiles] = useState([])
  const [selected, setSelected] = useState(new Set())
  const [summaries, setSummaries] = useState([])
  const [loadingSummaries, setLoadingSummaries] = useState(false)
  const [generatedCode, setGeneratedCode] = useState('')
  const [creatingPr, setCreatingPr] = useState(false)

  const selectedFiles = useMemo(() => Array.from(selected), [selected])

  async function fetchFiles() {
    try {
      setLoadingFiles(true) ;

      const { data } = await axios.get(`${API_BASE}/github/files`, { params: { owner, repo, ref } })
      setFiles(data.files)
      setSelected(new Set())
    } catch (err) {
      toast({ status: 'error', title: 'Failed to load files', description: err.message })
    } finally {
      setLoadingFiles(false)
    }
  }

  function toggle(path) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  async function getSummaries() {
    try {
      if (selectedFiles.length === 0) return toast({ status: 'warning', title: 'Select at least one file' })
      setLoadingSummaries(true)
      const { data } = await axios.post(`${API_BASE}/ai/summaries`, { owner, repo, ref, files: selectedFiles })
      setSummaries(data.summaries)
    } catch (err) {
      const msg = err?.response?.data?.error || err.message
      toast({ status: 'error', title: 'Failed to generate summaries', description: msg })
    } finally {
      setLoadingSummaries(false)
    }
  }

  async function generateCode(summary) {
    try {
      setGeneratedCode('')
      const { data } = await axios.post(`${API_BASE}/ai/generate`, { owner, repo, ref, files: selectedFiles, summary })
      setGeneratedCode(data.code)
    } catch (err) {
      const msg = err?.response?.data?.error || err.message
      toast({ status: 'error', title: 'Failed to generate test code', description: msg })
    }
  }

  async function createPr() {
    try {
      if (!generatedCode) return toast({ status: 'warning', title: 'Generate code first' })
      setCreatingPr(true)
      const testPath = `__tests__/ai/${Date.now()}-generated.test.tsx`
      const { data } = await axios.post(`${API_BASE}/github/create-pr`, {
        owner,
        repo,
        base: ref,
        files: [{ path: testPath, content: generatedCode }],
      })
      toast({ status: 'success', title: 'PR created', description: data.url })
    } catch (err) {
      const msg = err?.response?.data?.error || err.message
      toast({ status: 'error', title: 'Failed to create PR', description: msg })
    } finally {
      setCreatingPr(false)
    }
  }

  const panelBg = useColorModeValue('white', 'gray.800')
  const sectionBg = useColorModeValue('gray.50', 'gray.900')
  const borderCol = useColorModeValue('gray.200', 'gray.700')
  const subtleThumb = useColorModeValue('blackAlpha.200', 'whiteAlpha.300')
  const { colorMode, toggleColorMode } = useColorMode()

  return (
    <Stack spacing={8}>
      <Box
        borderRadius="2xl"
        p={{ base: 5, md: 8 }}
        bgGradient={useColorModeValue('linear(to-r, purple.50, blue.50)', 'linear(to-r, gray.800, gray.700)')}
        borderWidth="1px"
        borderColor={borderCol}
        position="relative"
        overflow="hidden"
      >
        <Flex align={{ base: 'flex-start', md: 'center' }} gap={4} wrap="wrap">
          <Box flex="1">
            <Heading size="2xl" mb={2}>AI Test Case Generator</Heading>
            <Text color="gray.500">Select repo files, get AI suggestions, generate tests, and open a PR.</Text>
          </Box>
          <HStack>
            <IconButton
              aria-label="Toggle color mode"
              onClick={toggleColorMode}
              icon={colorMode === 'light' ? <MoonIcon /> : <SunIcon />}
              variant="outline"
            />
          </HStack>
        </Flex>

        <HStack mt={6} spacing={6}>
          <Stat>
            <StatLabel>Files</StatLabel>
            <StatNumber>{files.length}</StatNumber>
            <StatHelpText>Loaded</StatHelpText>
          </Stat>
          <Stat>
            <StatLabel>Selected</StatLabel>
            <StatNumber>{selectedFiles.length}</StatNumber>
            <StatHelpText>For AI</StatHelpText>
          </Stat>
          <Stat>
            <StatLabel>Suggestions</StatLabel>
            <StatNumber>{summaries.length}</StatNumber>
            <StatHelpText>Generated</StatHelpText>
          </Stat>
          <Spacer />
        </HStack>
      </Box>

      <Grid templateColumns={{ base: '1fr', md: '1fr 2fr' }} gap={6}>
        <GridItem>
          <Card bg={panelBg} borderWidth="1px" borderColor={borderCol} shadow="md" rounded="2xl" _hover={{ shadow: 'lg' }}>
            <CardHeader pb={2}>
              <Heading size="md">Repository</Heading>
            </CardHeader>
            <CardBody pt={0}>
              <Stack spacing={4}>
                <HStack spacing={3} align="stretch">
                  <Input placeholder="owner" value={owner} onChange={(e) => setOwner(e.target.value)} size="md" />
                  <Input placeholder="repo" value={repo} onChange={(e) => setRepo(e.target.value)} size="md" />
                  <Input placeholder="branch or sha" value={ref} onChange={(e) => setRef(e.target.value)} size="md" />
                </HStack>
                <HStack>
                  <Button onClick={fetchFiles} isLoading={loadingFiles} colorScheme="purple" leftIcon={<SearchIcon />} alignSelf="flex-start">Load Files</Button>
                  <Badge colorScheme="purple" variant="subtle" borderRadius="md">{selectedFiles.length} selected</Badge>
                </HStack>

                <Box bg={sectionBg} borderWidth="1px" borderColor={borderCol} borderRadius="lg" p={0} maxH="420px" overflowY="auto" boxShadow="xs"
                  sx={{
                    '::-webkit-scrollbar': { width: '8px' },
                    '::-webkit-scrollbar-track': { bg: 'transparent' },
                    '::-webkit-scrollbar-thumb': { bg: subtleThumb, borderRadius: 'full' },
                  }}
                >
                  <Box position="sticky" top={0} zIndex={1} bg={useColorModeValue('gray.100', 'gray.700')} borderBottomWidth="1px" borderColor={borderCol} px={3} py={2}>
                    <HStack spacing={2} fontSize="xs" color="gray.600">
                      <Box w="24px"></Box>
                      <Text flex="1">File</Text>
                      <Text w="60px" textAlign="right">Size</Text>
                    </HStack>
                  </Box>
                  <Box px={3} py={2}>
                    {loadingFiles ? (
                      <Stack>
                        <Skeleton h="8" rounded="md" />
                        <Skeleton h="8" rounded="md" />
                        <Skeleton h="8" rounded="md" />
                        <Skeleton h="8" rounded="md" />
                      </Stack>
                    ) : files.length === 0 ? (
                      <HStack color="gray.500" px={2} py={6}>
                        <InfoOutlineIcon />
                        <Text>No files loaded. Enter owner/repo/branch and click Load Files.</Text>
                      </HStack>
                    ) : (
                      <List spacing={1}>
                        {files.map((f) => (
                          <ListItem key={f.path}>
                            <HStack
                              spacing={3}
                              py={2}
                              px={2}
                              borderRadius="md"
                              _hover={{ bg: useColorModeValue('white', 'gray.800'), shadow: 'xs' }}
                            >
                              <Checkbox isChecked={selected.has(f.path)} onChange={() => toggle(f.path)} colorScheme="purple" />
                              <Text fontSize="sm" flex="1" noOfLines={1}>{f.path}</Text>
                              <Tag size="sm" colorScheme="gray" variant="subtle" minW="60px" justifyContent="flex-end">{f.size || 0}</Tag>
                            </HStack>
                          </ListItem>
                        ))}
                      </List>
                    )}
                  </Box>
                </Box>

                <Button onClick={getSummaries} isLoading={loadingSummaries} colorScheme="teal" leftIcon={<RepeatIcon />} alignSelf="flex-start">Generate Summaries</Button>
              </Stack>
            </CardBody>
          </Card>
        </GridItem>

        <GridItem>
          <Stack spacing={6}>
            <Card bg={panelBg} borderWidth="1px" borderColor={borderCol} shadow="md" rounded="2xl" _hover={{ shadow: 'lg' }}>
              <CardHeader pb={2}>
                <Heading size="md">Suggested Test Cases</Heading>
              </CardHeader>
              <CardBody pt={0}>
                <Box bg={sectionBg} borderWidth="1px" borderColor={borderCol} borderRadius="lg" p={0} maxH="320px" overflowY="auto" boxShadow="xs"
                  sx={{
                    '::-webkit-scrollbar': { width: '8px' },
                    '::-webkit-scrollbar-track': { bg: 'transparent' },
                    '::-webkit-scrollbar-thumb': { bg: subtleThumb, borderRadius: 'full' },
                  }}
                >
                  <Box position="sticky" top={0} zIndex={1} bg={useColorModeValue('gray.100', 'gray.700')} borderBottomWidth="1px" borderColor={borderCol} px={3} py={2}>
                    <Text fontSize="xs" color="gray.600">AI suggestions</Text>
                  </Box>
                  <Box px={3} py={2}>
                    {loadingSummaries ? (
                      <Stack>
                        <SkeletonText noOfLines={3} spacing="3" />
                        <SkeletonText noOfLines={3} spacing="3" />
                      </Stack>
                    ) : summaries.length === 0 ? (
                      <HStack color="gray.500" px={2} py={6}>
                        <InfoOutlineIcon />
                        <Text>No summaries yet. Select files and click Generate Summaries.</Text>
                      </HStack>
                    ) : (
                      <List spacing={3}>
                        {summaries.map((s) => (
                          <ListItem key={s.id}>
                            <Box borderWidth="1px" borderColor={borderCol} borderRadius="lg" p={3} _hover={{ shadow: 'sm', borderColor: useColorModeValue('gray.300', 'gray.600') }}>
                              <Flex align="center" gap={3} wrap="wrap">
                                <Badge colorScheme="purple" variant="solid" borderRadius="md">{s.framework}</Badge>
                                <Tag
                                  color="white"
                                  bgGradient={s.difficulty === 'high' ? 'linear(to-r, red.500, red.600)' : s.difficulty === 'med' ? 'linear(to-r, orange.400, orange.500)' : 'linear(to-r, green.400, green.500)'}
                                  borderRadius="md"
                                >{s.difficulty}</Tag>
                                <Text fontWeight="semibold" flex="1" minW="200px">{s.title}</Text>
                                <Tooltip label="Generate Test Code" hasArrow>
                                  <Button size="sm" leftIcon={<ArrowForwardIcon />} onClick={() => generateCode(s)} colorScheme="blue">Generate Code</Button>
                                </Tooltip>
                              </Flex>
                              <Text mt={2} color="gray.600">{s.rationale}</Text>
                              <Text mt={1} fontSize="xs" color="gray.500">Files: {Array.isArray(s.files) ? s.files.join(', ') : ''}</Text>
                            </Box>
                          </ListItem>
                        ))}
                      </List>
                    )}
                  </Box>
                </Box>
              </CardBody>
            </Card>

            <Card bg={panelBg} borderWidth="1px" borderColor={borderCol} shadow="md" rounded="2xl" _hover={{ shadow: 'lg' }}>
              <CardHeader pb={2}>
                <Heading size="md">Generated Test Code</Heading>
              </CardHeader>
              <CardBody pt={0}>
                <Textarea value={generatedCode} onChange={(e) => setGeneratedCode(e.target.value)} minH="300px" fontFamily="mono" borderRadius="lg" bg={useColorModeValue('gray.50', 'gray.900')} _focus={{ boxShadow: '0 0 0 2px rgba(66,153,225,0.6)' }} />
                <HStack mt={4} spacing={3}>
                  <Button leftIcon={<DownloadIcon />} variant="outline" onClick={() => {
                    const blob = new Blob([generatedCode], { type: 'text/plain;charset=utf-8' })
                    const url = URL.createObjectURL(blob)
                    const a = document.createElement('a')
                    a.href = url
                    a.download = 'generated.test.tsx'
                    a.click()
                    URL.revokeObjectURL(url)
                  }}>Download</Button>
                  <Button colorScheme="blue" onClick={createPr} isLoading={creatingPr} leftIcon={<ExternalLinkIcon />}>Create PR (optional)</Button>
                </HStack>
              </CardBody>
            </Card>
          </Stack>
        </GridItem>
      </Grid>

      <Text fontSize="sm" color="gray.500">
        Backend: <Link href={API_BASE} isExternal>{API_BASE}</Link>
      </Text>
    </Stack>
  )
}


